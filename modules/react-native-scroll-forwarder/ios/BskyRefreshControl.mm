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

@interface BskyRefreshControl () <RCTBskyRefreshControlViewProtocol, UIScrollViewDelegate>
@end

@implementation BskyRefreshControl {
  __weak RCTScrollViewComponentView *_svcv;
  UIActivityIndicatorView *_spinner;
  UIImpactFeedbackGenerator *_haptic;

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
    _spinner.hidesWhenStopped = NO;
    _spinner.hidden = YES;
    _spinner.userInteractionEnabled = NO;
  }
  return self;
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

  [_svcv.scrollView insertSubview:_spinner atIndex:0];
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
  [_spinner removeFromSuperview];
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
  if (_spinner.hidden != hidden) {
    _spinner.hidden = hidden;
  }
  if (hidden) {
    if (!_refreshing && _spinner.isAnimating) {
      [_spinner stopAnimating];
    }
    return;
  }

  const auto &props = static_cast<const BskyRefreshControlProps &>(*_props);
  CGFloat progress = MIN(pull / BskyRefreshControlPullDistance, 1);
  CGFloat scale = 0.6 + 0.4 * progress;
  // Stays centred in the gap when pulled further than it needs to be
  CGFloat gap = MAX(pull, BskyRefreshControlPullDistance);

  _spinner.center = CGPointMake(CGRectGetMidX(scrollView.bounds), props.progressViewOffset - gap / 2);
  _spinner.transform = CGAffineTransformMakeScale(scale, scale);
  _spinner.alpha = progress * progress;
}

// MARK: - Refreshing

- (void)beginRefreshing
{
  // A pull that's still in progress shouldn't start another refresh when it's released
  _armed = NO;
  [self holdOpen];

  UIScrollView *scrollView = _svcv.scrollView;
  if (!scrollView || scrollView.isTracking || scrollView.isDecelerating) return;

  // Leave the scroll position alone if the top of the list isn't on screen
  CGFloat heldOffset = [self restingOffset] - _heldInset;
  if ([self pullDistance] >= 0 && scrollView.contentOffset.y != heldOffset) {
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
  [self updateSpinner];
}

- (void)playThresholdHaptic
{
  if (static_cast<const BskyRefreshControlProps &>(*_props).disableHaptics) return;
  if (!_haptic) {
    _haptic = [[UIImpactFeedbackGenerator alloc] initWithStyle:UIImpactFeedbackStyleMedium];
  }
  [_haptic impactOccurred];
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
      [self playThresholdHaptic];
    } else if (_armed && pull < BskyRefreshControlPullDistance - kDisarmSlop) {
      _armed = NO;
    }
  }

  [self updateSpinner];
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
  // Don't catch a fling back up the list
  if (targetContentOffset->y <= [self restingOffset]) {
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
