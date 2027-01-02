#import "BskyRefreshControl.h"

#import <React/RCTConversions.h>
#import <React/RCTScrollViewComponentView.h>
#import <react/renderer/components/ScrollForwarderViewSpec/ComponentDescriptors.h>
#import <react/renderer/components/ScrollForwarderViewSpec/EventEmitters.h>
#import <react/renderer/components/ScrollForwarderViewSpec/Props.h>
#import <react/renderer/components/ScrollForwarderViewSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

const CGFloat BskyRefreshControlPullDistance = 50.0;

// How far back up the pull has to go to disarm, so that the haptic doesn't chatter around the threshold
static const CGFloat kDisarmSlop = 6.0;
static const CFTimeInterval kCloseDuration = 0.25;

// These match the medium UIActivityIndicatorView, which can't be partially drawn
static const CGFloat kSpinnerSize = 20.0;
static const CGFloat kSpokeWidth = 8.0 / 3.0;
static const CGFloat kSpokeLength = 20.0 / 3.0;
static const NSUInteger kSpokeCount = 8;
// Any earlier and the content would still be covering the spokes as they appear. Keep in sync with PullSpokes.tsx.
static const CGFloat kFirstSpokePull = 22.0;

// The same haptic as UIRefreshControl, which is slightly stronger for faster pulls
void BskyPlayRefreshHaptic(CGFloat velocity)
{
  CGFloat pointsPerMs = MAX(0.1, MIN(fabs(velocity) / 1000, 3.1));
  UIImpactFeedbackGenerator *generator =
      [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleLight];
  [generator impactOccurredWithIntensity:0.85 + 0.15 * pointsPerMs / 3.1];
}

@interface BskyRefreshControl () <RCTBskyRefreshControlViewProtocol, UIScrollViewDelegate>
@end

@implementation BskyRefreshControl {
  __weak RCTScrollViewComponentView *_svcv;
  UIView *_indicator;
  NSArray<UIView *> *_spokes;
  UIActivityIndicatorView *_spinner;

  BOOL _armed;
  BOOL _refreshing;

  // How much we've added to the scroll view's top inset to hold it open
  CGFloat _heldInset;
  CGFloat _insetTopWhileHeld;
  CADisplayLink *_closeLink;
  CFTimeInterval _closeElapsed;
}

+ (ComponentDescriptorProvider)componentDescriptorProvider
{
  return concreteComponentDescriptorProvider<BskyRefreshControlComponentDescriptor>();
}

+ (BOOL)shouldBeRecycled
{
  return NO;
}

+ (BskyRefreshControl *)refreshControlInView:(UIView *)containerView
{
  for (UIView *subview in containerView.subviews) {
    if ([subview isKindOfClass:[BskyRefreshControl class]]) {
      return (BskyRefreshControl *)subview;
    }
  }
  return nil;
}

- (instancetype)initWithFrame:(CGRect)frame
{
  if (self = [super initWithFrame:frame]) {
    static const auto defaultProps = std::make_shared<const BskyRefreshControlProps>();
    _props = defaultProps;
    self.hidden = YES;

    _spinner = [[UIActivityIndicatorView alloc] initWithActivityIndicatorStyle:UIActivityIndicatorViewStyleMedium];

    _indicator = [[UIView alloc] initWithFrame:CGRectMake(0, 0, kSpinnerSize, kSpinnerSize)];
    _indicator.hidden = YES;
    _indicator.userInteractionEnabled = NO;
    _spinner.center = CGPointMake(kSpinnerSize / 2, kSpinnerSize / 2);
    [_indicator addSubview:_spinner];
    [self addSpokes];
  }
  return self;
}

- (void)addSpokes
{
  NSMutableArray<UIView *> *spokes = [NSMutableArray new];
  CGFloat radius = (kSpinnerSize - kSpokeLength) / 2;
  for (NSUInteger i = 0; i < kSpokeCount; i++) {
    CGFloat angle = 2 * M_PI * i / kSpokeCount;
    UIView *spoke = [[UIView alloc] initWithFrame:CGRectMake(0, 0, kSpokeWidth, kSpokeLength)];
    spoke.layer.cornerRadius = kSpokeWidth / 2;
    spoke.backgroundColor = _spinner.color;
    spoke.alpha = 0;
    spoke.center = CGPointMake(kSpinnerSize / 2 + radius * sin(angle), kSpinnerSize / 2 - radius * cos(angle));
    spoke.transform = CGAffineTransformMakeRotation(angle);
    [_indicator addSubview:spoke];
    [spokes addObject:spoke];
  }
  _spokes = spokes;
}

// MARK: - Props

- (void)updateProps:(Props::Shared const &)props oldProps:(Props::Shared const &)oldProps
{
  const auto &oldViewProps = static_cast<const BskyRefreshControlProps &>(*_props);
  const auto &newViewProps = static_cast<const BskyRefreshControlProps &>(*props);

  BOOL tintColorChanged = oldViewProps.tintColor != newViewProps.tintColor;
  BOOL offsetChanged = oldViewProps.progressViewOffset != newViewProps.progressViewOffset;
  // The count changes after every onRefresh. If JS has handled it without setting `refreshing`, we need to close.
  BOOL refreshingChanged = oldViewProps.refreshing != newViewProps.refreshing ||
      oldViewProps.refreshEventCount != newViewProps.refreshEventCount;
  BOOL refreshing = newViewProps.refreshing;

  [super updateProps:props oldProps:oldProps];

  if (tintColorChanged) {
    _spinner.color = RCTUIColorFromSharedColor(newViewProps.tintColor);
    for (UIView *spoke in _spokes) {
      spoke.backgroundColor = _spinner.color;
    }
  }
  if (offsetChanged) {
    [self updateSpinner];
  }
  if (refreshingChanged) {
    if (refreshing) {
      [self beginRefreshing];
    } else {
      [self endRefreshing];
    }
  }
}

// MARK: - Attaching

- (void)didMoveToSuperview
{
  [super didMoveToSuperview];
  [self detach];
  if (self.superview) {
    [self attach];
  }
}

- (void)attach
{
  _svcv = [RCTScrollViewComponentView findScrollViewComponentViewForView:self];
  if (!_svcv) return;

  [_svcv.scrollView insertSubview:_indicator atIndex:0];
  [_svcv.scrollViewDelegateSplitter addDelegate:self];

  if (static_cast<const BskyRefreshControlProps &>(*_props).refreshing) {
    [self beginRefreshing];
  }
}

- (void)detach
{
  if (!_svcv) return;

  if (_heldInset > 0) {
    UIScrollView *scrollView = _svcv.scrollView;
    [self setHeldInset:0 contentOffsetY:MAX(scrollView.contentOffset.y, [self restingOffset])];
  }
  [self stopClosing];
  _refreshing = NO;
  _armed = NO;
  [_spinner stopAnimating];
  [_indicator removeFromSuperview];
  [_svcv.scrollViewDelegateSplitter removeDelegate:self];
  _svcv = nil;
}

// MARK: - Geometry

// The content offset at which the content sits at the top, ignoring any space we're holding open
- (CGFloat)restingOffset
{
  return -(_svcv.scrollView.adjustedContentInset.top - [self appliedInset]);
}

// React Native overwrites the whole inset when the contentInset prop changes, taking ours with it
- (CGFloat)appliedInset
{
  return _svcv.scrollView.contentInset.top == _insetTopWhileHeld ? _heldInset : 0;
}

- (CGFloat)pullDistance
{
  return [self restingOffset] - _svcv.scrollView.contentOffset.y;
}

- (void)setHeldInset:(CGFloat)heldInset
{
  [self setHeldInset:heldInset contentOffsetY:_svcv.scrollView.contentOffset.y];
}

- (void)setHeldInset:(CGFloat)heldInset contentOffsetY:(CGFloat)offsetY
{
  UIScrollView *scrollView = _svcv.scrollView;
  CGFloat appliedInset = [self appliedInset];
  _heldInset = heldInset;
  if (!scrollView || heldInset == appliedInset) return;

  UIEdgeInsets inset = scrollView.contentInset;
  inset.top += heldInset - appliedInset;
  _insetTopWhileHeld = inset.top;
  scrollView.contentInset = inset;
  // UIKit often moves the content itself when the inset changes, and every move emits a scroll event
  if (fabs(scrollView.contentOffset.y - offsetY) > 0.01) {
    scrollView.contentOffset = CGPointMake(scrollView.contentOffset.x, offsetY);
  }
}

- (void)updateSpinner
{
  UIScrollView *scrollView = _svcv.scrollView;
  if (!scrollView) return;

  CGFloat pull = [self pullDistance];
  BOOL hidden = pull <= 0;
  if (_indicator.hidden != hidden) {
    _indicator.hidden = hidden;
  }
  if (hidden) {
    if (!_refreshing && _spinner.isAnimating) {
      [_spinner stopAnimating];
    }
    return;
  }

  // Stays centred in the gap when pulled further than it needs to be
  CGFloat centerY = -MAX(pull, BskyRefreshControlPullDistance) / 2;
  CGFloat scale = 1;
  CGFloat alpha = 1;

  if (_spinner.isAnimating) {
    CGFloat progress = MIN(pull / BskyRefreshControlPullDistance, 1);
    scale = 0.6 + 0.4 * progress;
    alpha = progress * progress;
  } else {
    // Stays still while the content moves out from in front of it
    centerY = -pull - centerY;
  }

  const auto &props = static_cast<const BskyRefreshControlProps &>(*_props);
  _indicator.center = CGPointMake(CGRectGetMidX(scrollView.bounds), props.progressViewOffset + centerY);
  _indicator.transform = CGAffineTransformMakeScale(scale, scale);
  _indicator.alpha = alpha;
  [self updateSpokesWithPull:pull];
}

// Draws the spokes in one by one, with the last one landing as the pull reaches the trigger
- (void)updateSpokesWithPull:(CGFloat)pull
{
  CGFloat step = (BskyRefreshControlPullDistance - kFirstSpokePull) / kSpokeCount;
  for (NSUInteger i = 0; i < kSpokeCount; i++) {
    CGFloat start = kFirstSpokePull + step * i;
    CGFloat progress = (pull - start) / (BskyRefreshControlPullDistance - start);
    // Gets fainter clockwise, over about the same range as the system spinner
    CGFloat maxAlpha = 0.85 - 0.08 * i;
    _spokes[i].alpha = _spinner.isAnimating ? 0 : maxAlpha * MAX(0, MIN(progress, 1));
  }
}

// MARK: - Refreshing

- (void)beginRefreshing
{
  // A pull that's still in progress shouldn't start another refresh when it's released
  _armed = NO;
  [self holdOpen];

  UIScrollView *scrollView = _svcv.scrollView;
  if (!scrollView || scrollView.isDragging || scrollView.isDecelerating) return;

  // Leave the scroll position alone if the top of the list isn't on screen
  if ([self pullDistance] >= 0) {
    [self scrollToHeldOffset];
  }
}

- (void)scrollToHeldOffset
{
  UIScrollView *scrollView = _svcv.scrollView;
  CGFloat heldOffset = [self restingOffset] - _heldInset;
  if (scrollView.contentOffset.y != heldOffset) {
    [scrollView setContentOffset:CGPointMake(scrollView.contentOffset.x, heldOffset) animated:YES];
  }
}

- (void)holdOpen
{
  if (!_svcv) return;
  [self stopClosing];
  [self setHeldInset:BskyRefreshControlPullDistance];
  if (!_refreshing) {
    _refreshing = YES;
    [_spinner startAnimating];
    [self updateSpinner];
  }
}

- (void)endRefreshing
{
  if (!_refreshing) return;
  _refreshing = NO;

  if ([self pullDistance] <= 0) {
    [self didClose];
    return;
  }
  _closeElapsed = 0;
  _closeLink = [CADisplayLink displayLinkWithTarget:self selector:@selector(handleCloseStep:)];
  _closeLink.preferredFrameRateRange = CAFrameRateRangeMake(60, 120, 120);
  [_closeLink addToRunLoop:[NSRunLoop mainRunLoop] forMode:NSRunLoopCommonModes];
}

/*
 * Shrinks the inset and only brings the content along while it's resting against it. Animating to an absolute offset
 * instead would scroll back to the top if new rows were inserted above the scroll position by the refresh. Stepping it
 * manually also emits a scroll event per frame, which the headers that follow the scroll position rely on.
 */
- (void)handleCloseStep:(CADisplayLink *)link
{
  UIScrollView *scrollView = _svcv.scrollView;
  if (!scrollView) {
    [self stopClosing];
    return;
  }
  // Closing while the gap is being dragged or is bouncing would fight UIKit for the content offset
  if (_isForwardedPanActive || scrollView.isTracking || scrollView.isDragging || scrollView.isDecelerating) return;

  _closeElapsed += link.targetTimestamp - link.timestamp;
  CGFloat t = MIN(_closeElapsed / kCloseDuration, 1);
  CGFloat heldInset = BskyRefreshControlPullDistance * pow(1 - t, 3);
  [self setHeldInset:heldInset contentOffsetY:MAX(scrollView.contentOffset.y, [self restingOffset] - heldInset)];

  if (t >= 1) {
    [self didClose];
  }
}

- (void)setIsForwardedPanActive:(BOOL)isForwardedPanActive
{
  _isForwardedPanActive = isForwardedPanActive;
  // Whoever is forwarding the pan settles the content on release, so there's nothing left to animate
  if (!isForwardedPanActive && _closeLink) {
    [self didClose];
  }
}

- (void)stopClosing
{
  [_closeLink invalidate];
  _closeLink = nil;
}

- (void)didClose
{
  [self stopClosing];
  [self setHeldInset:0];
  [_spinner stopAnimating];
  [self updateSpinner];
}

- (void)playThresholdHapticWithVelocity:(CGFloat)velocity
{
  if (static_cast<const BskyRefreshControlProps &>(*_props).disableHaptics) return;
  BskyPlayRefreshHaptic(velocity);
}

// MARK: - UIScrollViewDelegate

- (void)scrollViewDidScroll:(UIScrollView *)scrollView
{
  CGFloat pull = [self pullDistance];

  if (_closeLink && pull <= 0) {
    [self didClose];
  }

  if (scrollView.isDragging && !_refreshing && _heldInset == 0) {
    if (!_armed && pull >= BskyRefreshControlPullDistance) {
      _armed = YES;
      [self playThresholdHapticWithVelocity:[scrollView.panGestureRecognizer velocityInView:scrollView].y];
    } else if (_armed && pull < BskyRefreshControlPullDistance - kDisarmSlop) {
      _armed = NO;
    }
  }

  [self updateSpinner];
}

// A refresh that starts while the list is scrolling to the top can only open the gap once it gets there
- (void)scrollViewDidEndScrollingAnimation:(UIScrollView *)scrollView
{
  if (_refreshing && fabs([self pullDistance]) < 1) {
    [self scrollToHeldOffset];
  }
}

- (void)scrollViewWillEndDragging:(UIScrollView *)scrollView
                     withVelocity:(CGPoint)velocity
              targetContentOffset:(inout CGPoint *)targetContentOffset
{
  /*
   * Changing the inset here rather than in didEndDragging means it's in place before UIKit works out where the content
   * should bounce back to, so the release is one continuous native bounce.
   */
  if (_armed) {
    [self holdOpen];
  } else if (_closeLink) {
    [self didClose];
  } else {
    return;
  }
  /*
   * Setting a target replaces the bounce with a direct animation that loses the momentum of the pull, so it's only for
   * a release on the way back up. That could otherwise come to rest partway into the gap. Flings up the list are left
   * alone.
   */
  if (velocity.y > 0 && targetContentOffset->y <= [self restingOffset]) {
    targetContentOffset->y = [self restingOffset] - _heldInset;
  }
}

- (void)scrollViewDidEndDragging:(UIScrollView *)scrollView willDecelerate:(BOOL)decelerate
{
  if (_armed) {
    _armed = NO;
    if (_eventEmitter) {
      static_cast<const BskyRefreshControlEventEmitter &>(*_eventEmitter).onRefresh({});
    }
  }
}

@end
