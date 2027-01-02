#import "ScrollForwarderView.h"
#import "BskyRefreshControl.h"

#import <React/RCTEnhancedScrollView.h>
#import <React/RCTScrollViewComponentView.h>
#import <React/RCTSurfaceTouchHandler.h>
#import <react/renderer/components/ScrollForwarderViewSpec/ComponentDescriptors.h>
#import <react/renderer/components/ScrollForwarderViewSpec/EventEmitters.h>
#import <react/renderer/components/ScrollForwarderViewSpec/Props.h>
#import <react/renderer/components/ScrollForwarderViewSpec/RCTComponentViewHelpers.h>

#import <React/RCTFabricComponentsPlugins.h>

using namespace facebook::react;

static const CGFloat kDampingFactor = 0.55;
// The top speed that free scrolling can have
static const CGFloat kMaxVelocity = 5000.0;
// Free scrolling decay. This seems to be close to the default iOS value
static const CGFloat kVelocityDecay = 0.9875;
// What scroll release velocity will actually trigger free scrolling
static const CGFloat kMinimumVelocity = 5.0;

@interface ScrollForwarderView () <RCTScrollForwarderViewViewProtocol, UIGestureRecognizerDelegate>

@end

@implementation ScrollForwarderView {
  NSArray<UIGestureRecognizer *> * _cancelGestureRecognizers;
  RCTScrollViewComponentView * _svcv;
  // The focused tab, and so the scroll view, can change before the refresh finishes
  __weak BskyRefreshControl * _activeRefreshControl;
  __weak BskyRefreshControl * _draggedRefreshControl;
  // Set instead of _activeRefreshControl when the list doesn't have one
  __weak UIScrollView * _heldScrollView;
  CGPoint _initialOffset;
  
  CADisplayLink * _displayLink;
  CGFloat _currentVelocity;
  CGFloat _accumulatedTranslation;
  
  bool _didImpact;
  BOOL _isPanning;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<ScrollForwarderViewComponentDescriptor>();
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps = std::make_shared<const ScrollForwarderViewProps>();
    _props = defaultProps;
    
    UIPanGestureRecognizer *pg = [[UIPanGestureRecognizer alloc] initWithTarget:self action:@selector(handlePan:)];
    pg.delegate = self;
    pg.cancelsTouchesInView = false;
    [self addGestureRecognizer:pg];
    
    UITapGestureRecognizer *tg = [[UITapGestureRecognizer alloc] initWithTarget:self action:@selector(handleTap:)];
    [tg setEnabled:false];
    tg.delegate = self;
    
    UILongPressGestureRecognizer *lpg = [[UILongPressGestureRecognizer alloc] initWithTarget:self action:@selector(handleLongPress:)];
    [lpg setMinimumPressDuration:0.01];
    [lpg setEnabled:false];
    lpg.delegate = self;
    
    NSArray<UIGestureRecognizer *> *cancelGestureRecognizers = [NSArray arrayWithObjects:lpg, tg, nil];
    _cancelGestureRecognizers = cancelGestureRecognizers;
  }

  return self;
}

// MARK: - Lifecycle

- (void)dealloc
{
  [self endForwardedPan];
  [self stopAnimation];
  [self removeCancelGestureRecognizers];
  _svcv = nil;
  
  for (UIGestureRecognizer *gr in _cancelGestureRecognizers) {
    gr.delegate = nil;
  }
}

- (void)prepareForRecycle
{
  [super prepareForRecycle];
  [self endForwardedPan];
  [self stopAnimation];
  [self removeCancelGestureRecognizers];
  _svcv = nil;
}

// MARK: - Props

- (void)updateProps:(Props::Shared const &)props oldProps:(Props::Shared const &)oldProps
{
  const auto &oldViewProps = *std::static_pointer_cast<ScrollForwarderViewProps const>(_props);
  const auto &newViewProps = *std::static_pointer_cast<ScrollForwarderViewProps const>(props);

  if (oldViewProps.scrollViewTag != newViewProps.scrollViewTag) {
    [self findScrollViewWithTag:newViewProps.scrollViewTag];
  }
  
  if (oldViewProps.refreshing != newViewProps.refreshing) {
    if (!newViewProps.refreshing) {
      [self endRefreshing];
    }
  }
  
  [super updateProps:props oldProps:oldProps];
}

// MARK: - UIGestureRecognizerDelegate

- (BOOL)gestureRecognizer:(UIGestureRecognizer *)gestureRecognizer shouldRecognizeSimultaneouslyWithGestureRecognizer:(UIGestureRecognizer *)otherGestureRecognizer
{
  if ([gestureRecognizer isKindOfClass:[UIPanGestureRecognizer class]] && [otherGestureRecognizer isKindOfClass:[UIPanGestureRecognizer class]]) {
    return NO;
  }
  
  return YES;
}

- (BOOL)gestureRecognizerShouldBegin:(UIGestureRecognizer *)gestureRecognizer
{
  if (![gestureRecognizer isKindOfClass:[UIPanGestureRecognizer class]]) {
    return YES;
  }
  
  UIPanGestureRecognizer *pg = (UIPanGestureRecognizer *)gestureRecognizer;
  CGPoint velocity = [pg velocityInView:self];
  
  return fabs(velocity.y) > fabs(velocity.x);
}

- (void)touchesBegan:(NSSet<UITouch *> *)touches withEvent:(UIEvent *)event
{
  [self stopAnimationFromTouch];
  [super touchesBegan:touches withEvent:event];
}

// MARK: - Scroll Forwarding

- (void)removeCancelGestureRecognizers
{
  if (!_svcv) return;
  for (UIGestureRecognizer *gr in _cancelGestureRecognizers) {
    [_svcv.scrollView removeGestureRecognizer:gr];
  }
}

- (void)addCancelGestureRecognizers
{
  if (!_svcv) return;
  for (UIGestureRecognizer *gr in _cancelGestureRecognizers) {
    [_svcv.scrollView addGestureRecognizer:gr];
  }
}

- (void)enableCancelGestureRecognizers
{
  for (UIGestureRecognizer *gr in _cancelGestureRecognizers) {
    [gr setEnabled:true];
  }
}

- (void)disableCancelGestureRecognizers
{
  for (UIGestureRecognizer *gr in _cancelGestureRecognizers) {
    [gr setEnabled:false];
  }
}

- (void)scrollToOffset:(CGPoint)offset animated:(bool)animated
{
  if (!_svcv) return;
  [_svcv scrollToOffset:offset animated:animated];
}

- (void)stopAnimation
{
  [self disableCancelGestureRecognizers];
  [_displayLink invalidate];
  _displayLink = nil;
}

- (void)handlePan:(UIPanGestureRecognizer *)gesture {
  // The lookup in updateProps can miss if the list wasn't attached to the window yet, so retry when a pan starts
  if (gesture.state == UIGestureRecognizerStateBegan && !_svcv) {
    const auto &props = *std::static_pointer_cast<ScrollForwarderViewProps const>(_props);
    [self findScrollViewWithTag:props.scrollViewTag];
  }

  // Checked first because ending the pan can open or close the gap that the pull is measured from
  BOOL isPulled = _svcv && _svcv.scrollView.contentOffset.y < [self topOffset];
  if (gesture.state == UIGestureRecognizerStateEnded || gesture.state == UIGestureRecognizerStateCancelled) {
    [self endForwardedPan];
    isPulled = isPulled || (_svcv && _svcv.scrollView.contentOffset.y < [self topOffset]);
  }

  if (!_svcv) return;
  
  UIScrollView *sv = _svcv.scrollView;
  
  CGPoint translation = [gesture translationInView:self];
  
  if (gesture.state == UIGestureRecognizerStateBegan) {
    _didImpact = false;
    [self cancelReactTouches];
    _isPanning = YES;
    _draggedRefreshControl = [self refreshControl];
    _draggedRefreshControl.isForwardedPanActive = YES;

    if (sv.contentOffset.y < [self topOffset]) {
      CGPoint newOffset = CGPointMake(sv.contentOffset.x, [self topOffset]);
      sv.contentOffset = newOffset;
    }
    
    _initialOffset = sv.contentOffset;
  }
  
  if (gesture.state == UIGestureRecognizerStateChanged) {
    CGPoint newOffset = CGPointMake(sv.contentOffset.x, [self dampenOffset:(-translation.y + _initialOffset.y)]);
    sv.contentOffset = newOffset;
    
    if ([self canRefresh] && !_didImpact) {
      BskyRefreshControl *refreshControl = [self refreshControl];
      CGFloat velocity = [gesture velocityInView:self].y;
      if (refreshControl) {
        [refreshControl playThresholdHapticWithVelocity:velocity];
      } else {
        BskyPlayRefreshHaptic(velocity);
      }
      _didImpact = true;
      [self refresh];
    }
  }
  
  if (gesture.state == UIGestureRecognizerStateCancelled && isPulled) {
    [self settlePull];
  }

  if (gesture.state == UIGestureRecognizerStateEnded) {
    CGPoint velocity = [gesture velocityInView:self];

    if (isPulled) {
      [self settlePull];
      return;
    }
    
    if (abs(velocity.y) < 250) {
      return;
    }
    
    [self startDecayWithInitialTranslation:translation.y velocity:velocity.y];
  }
}

- (void)settlePull
{
  UIScrollView *sv = _svcv.scrollView;
  CGFloat offsetY = [self topOffset];
  if (_heldScrollView == sv) {
    offsetY -= BskyRefreshControlPullDistance;
  }
  [self scrollToOffset:CGPointMake(sv.contentOffset.x, offsetY) animated:true];
}

- (void)endForwardedPan
{
  _isPanning = NO;
  _draggedRefreshControl.isForwardedPanActive = NO;
  _draggedRefreshControl = nil;
}

/*
 * Setting contentOffset used to emit scroll events that made the ScrollView take the JS responder, which cancelled any
 * press that started on the header or during a fling. Since React Native 0.88 (react/react-native#57546) programmatic
 * scrolls no longer steal the responder, so e.g. a short drag starting on the avatar would fire its onPress on
 * release. Cancel the surface's JS touches ourselves instead, the same way react-native-gesture-handler does.
 */
- (void)cancelReactTouches
{
  for (UIView *view = self.superview; view; view = view.superview) {
    for (UIGestureRecognizer *gr in view.gestureRecognizers) {
      if ([gr isKindOfClass:[RCTSurfaceTouchHandler class]]) {
        [gr setEnabled:false];
        [gr setEnabled:true];
        return;
      }
    }
  }
}

// Includes the space that's held open during a refresh, so that scrolling from the header doesn't collapse it
- (CGFloat)topOffset
{
  return -_svcv.scrollView.contentInset.top;
}

- (BOOL)canRefresh
{
  if (static_cast<const ScrollForwarderViewProps &>(*_props).refreshing) return NO;
  return [self topOffset] - _svcv.scrollView.contentOffset.y >= BskyRefreshControlPullDistance;
}

- (CGFloat)dampenOffset:(CGFloat)offset
{
  CGFloat overscroll = offset - [self topOffset];
  if (overscroll < 0) {
    return offset - (overscroll * kDampingFactor);
  }
  return offset;
}

- (void)handleTap:(UITapGestureRecognizer *)gesture {
  [self stopAnimationFromTouch];
}

- (void)handleLongPress:(UILongPressGestureRecognizer *)gesture {
  [self stopAnimationFromTouch];
}

// Like a native scroll view, a touch that stops the fling shouldn't also press whatever is under the finger
- (void)stopAnimationFromTouch
{
  if (_displayLink) {
    [self cancelReactTouches];
  }
  [self stopAnimation];
}

- (void)startDecayWithInitialTranslation:(CGFloat)translation velocity:(CGFloat)startVelocity
{
  if (!_svcv) return;
  
  startVelocity = MAX(-kMaxVelocity, MIN(kMaxVelocity, startVelocity));
  _currentVelocity = startVelocity;
  _accumulatedTranslation = -translation;
  
  [self enableCancelGestureRecognizers];
  
  [_displayLink invalidate];
  
  CADisplayLink *link = [CADisplayLink displayLinkWithTarget:self selector:@selector(handleDecayStep:)];
  
  link.preferredFramesPerSecond = 60;
  [link addToRunLoop:[NSRunLoop mainRunLoop] forMode:NSRunLoopCommonModes];
  _displayLink = link;
}

- (void)handleDecayStep:(CADisplayLink *)link
{
  _currentVelocity *= kVelocityDecay;
  
  CGFloat delta = -_currentVelocity / link.preferredFramesPerSecond;
  _accumulatedTranslation += delta;
  
  CGFloat rawY = _accumulatedTranslation + _initialOffset.y;
  CGFloat topOffset = [self topOffset];
  CGFloat nextY = MAX(rawY, topOffset);
  
  CGPoint newOffset = CGPointMake(
    _svcv.scrollView.contentOffset.x,
    nextY
  );
  _svcv.scrollView.contentOffset = newOffset;
  
  if (fabs(_currentVelocity) < kMinimumVelocity || nextY <= topOffset) {
    [link invalidate];
    _displayLink = nil;
    [self disableCancelGestureRecognizers];
  }
}

/*
 * The JS side passes the native tag of the focused tab's list as scrollViewTag. Fabric sets each component view's
 * UIView tag to its React tag, so we can search the window for it rather than walking a hardcoded path through the
 * profile screen's view hierarchy. That path broke whenever a wrapper view was added around the pager (most recently
 * RNGH's RNGestureHandlerDetector).
 */
- (void)findScrollViewWithTag:(NSInteger)tag
{
  [self removeCancelGestureRecognizers];
  _svcv = nil;
  
  if (tag <= 0 || !self.window) return;
  
  RCTScrollViewComponentView *svcv = [self findScrollViewComponentViewWithTag:tag inView:self.window];
  
  if (!svcv) return;
  
  _svcv = svcv;
  [self addCancelGestureRecognizers];
}

// Matches on class as well as tag, since non-React views can have tags that collide with React tags
- (RCTScrollViewComponentView *)findScrollViewComponentViewWithTag:(NSInteger)tag inView:(UIView *)view
{
  for (UIView *subview in view.subviews) {
    if (subview.tag == tag && [subview isKindOfClass:[RCTScrollViewComponentView class]]) {
      return (RCTScrollViewComponentView *)subview;
    }
    
    RCTScrollViewComponentView *svcv = [self findScrollViewComponentViewWithTag:tag inView:subview];
    if (svcv) return svcv;
  }
  return nil;
}

- (BskyRefreshControl *)refreshControl
{
  return _svcv ? [BskyRefreshControl refreshControlInView:_svcv.containerView] : nil;
}

- (void)refresh
{
  _activeRefreshControl = [self refreshControl];
  if (_activeRefreshControl) {
    [_activeRefreshControl beginRefreshing];
  } else {
    // Not every tab's list can be refreshed by itself
    _heldScrollView = _svcv.scrollView;
  }

  if (_eventEmitter) {
    static_cast<const ScrollForwarderViewEventEmitter &>(*_eventEmitter).onRefresh({});
  }
}

- (void)endRefreshing
{
  if (_activeRefreshControl) {
    [_activeRefreshControl endRefreshing];
    _activeRefreshControl = nil;
  } else if (_heldScrollView) {
    UIScrollView *scrollView = _heldScrollView;
    _heldScrollView = nil;
    CGFloat topOffset = -scrollView.contentInset.top;
    if (!_isPanning && scrollView.contentOffset.y < topOffset) {
      [scrollView setContentOffset:CGPointMake(scrollView.contentOffset.x, topOffset) animated:YES];
    }
  }
}

Class<RCTComponentViewProtocol> ScrollForwarderViewCls(void)
{
  return ScrollForwarderView.class;
}

@end
