#import "BskyRefreshControl.h"
#import "BskyRefreshSpinner.h"

#import <React/RCTConversions.h>
#import <React/RCTScrollViewComponentView.h>
#import <react/renderer/components/ScrollForwarderViewSpec/ComponentDescriptors.h>
#import <react/renderer/components/ScrollForwarderViewSpec/EventEmitters.h>
#import <react/renderer/components/ScrollForwarderViewSpec/Props.h>
#import <react/renderer/components/ScrollForwarderViewSpec/RCTComponentViewHelpers.h>

using namespace facebook::react;

const CGFloat BskyRefreshControlPullDistance = 50.0;

static const CFTimeInterval kCloseDuration = 0.25;
// Roughly how far a scroll view travels after a release, in points for each point per millisecond of velocity
static const CGFloat kDecelerationDistance = 500.0;

// Any earlier and the content would still be covering the spokes as they appear. Keep in sync with PullSpinner.tsx.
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
  BskyRefreshSpinner *_spinner;

  // Each drag can only refresh once, and not if it starts already past the threshold
  BOOL _canTrigger;
  BOOL _refreshing;
  // Once a finished refresh has closed, the rest of the same drag shouldn't bring the spinner back
  BOOL _hiddenUntilNextDrag;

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

    _spinner = [BskyRefreshSpinner new];
    _spinner.hidden = YES;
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
  _canTrigger = NO;
  [self resetSpinner];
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

- (BOOL)isBeingDragged
{
  return _isForwardedPanActive || _svcv.scrollView.isDragging;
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
  // Not exactly 0, because closing leaves a rounding error behind
  BOOL closed = pull < 0.5;
  if (closed && !_refreshing) {
    if (![self isBeingDragged]) {
      [self resetSpinner];
    } else if (!_canTrigger) {
      _hiddenUntilNextDrag = YES;
    }
  }
  BOOL hidden = closed || _hiddenUntilNextDrag;
  if (_spinner.hidden != hidden) {
    _spinner.hidden = hidden;
  }
  if (hidden) return;

  // Stays centred in the gap when pulled further than it needs to be
  CGFloat centerY = -MAX(pull, BskyRefreshControlPullDistance) / 2;
  CGFloat scale = 1;
  CGFloat alpha = 1;

  if (_spinner.isSpinning) {
    CGFloat progress = MIN(pull / BskyRefreshControlPullDistance, 1);
    scale = 0.6 + 0.4 * progress;
    alpha = progress * progress;
  } else {
    // Stays still while the content moves out from in front of it
    centerY = -pull - centerY;
  }

  const auto &props = static_cast<const BskyRefreshControlProps &>(*_props);
  _spinner.center = CGPointMake(CGRectGetMidX(scrollView.bounds), props.progressViewOffset + centerY);
  _spinner.transform = CGAffineTransformMakeScale(scale, scale);
  _spinner.alpha = alpha;
  [_spinner drawWithProgress:(pull - kFirstSpokePull) / (BskyRefreshControlPullDistance - kFirstSpokePull)];
}

- (void)resetSpinner
{
  _hiddenUntilNextDrag = NO;
  [_spinner reset];
}

// MARK: - Refreshing

- (void)beginRefreshing
{
  [self holdOpen];

  UIScrollView *scrollView = _svcv.scrollView;
  if (!scrollView || [self isBeingDragged] || scrollView.isDecelerating) return;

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
  _canTrigger = NO;
  [self stopClosing];
  // Changing the inset during a drag would make the content jump, so that has to wait for the release
  if (![self isBeingDragged]) {
    [self setHeldInset:BskyRefreshControlPullDistance];
  }
  if (!_refreshing) {
    _refreshing = YES;
    _hiddenUntilNextDrag = NO;
    [_spinner startSpinning];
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
  // It's only open because it's being dragged, so it closes by itself on release
  if (_heldInset == 0) return;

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
  if ([self isBeingDragged] || scrollView.isTracking || scrollView.isDecelerating) return;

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
  if (isForwardedPanActive) return;
  // Whoever is forwarding the pan settles the content on release, so there's nothing to animate
  if (_closeLink) {
    [self didClose];
  } else if (_refreshing) {
    [self setHeldInset:BskyRefreshControlPullDistance];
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

- (void)playThresholdHapticWithVelocity:(CGFloat)velocity
{
  if (static_cast<const BskyRefreshControlProps &>(*_props).disableHaptics) return;
  BskyPlayRefreshHaptic(velocity);
}

// MARK: - Accessibility

- (BOOL)accessibilityScroll:(UIAccessibilityScrollDirection)direction
{
  if (direction != UIAccessibilityScrollDirectionUp || !_svcv || _refreshing || [self pullDistance] <= -1) return NO;

  [self holdOpen];
  [self scrollToHeldOffset];
  if (self.accessibilityLabel.length > 0) {
    UIAccessibilityPostNotification(UIAccessibilityAnnouncementNotification, self.accessibilityLabel);
  }
  if (_eventEmitter) {
    static_cast<const BskyRefreshControlEventEmitter &>(*_eventEmitter).onRefresh({});
  }
  return YES;
}

// MARK: - UIScrollViewDelegate

- (void)scrollViewWillBeginDragging:(UIScrollView *)scrollView
{
  _canTrigger = !_refreshing && _heldInset == 0 && [self pullDistance] < BskyRefreshControlPullDistance;
  if (_canTrigger) {
    [self resetSpinner];
  }
}

- (void)scrollViewDidScroll:(UIScrollView *)scrollView
{
  CGFloat pull = [self pullDistance];

  if (_closeLink && pull <= 0) {
    [self didClose];
  }

  if (_canTrigger && scrollView.isDragging && pull >= BskyRefreshControlPullDistance) {
    CGFloat velocity = [scrollView.panGestureRecognizer velocityInView:scrollView].y;
    [_spinner settleWithVelocity:velocity];
    [self playThresholdHapticWithVelocity:velocity];
    [self holdOpen];
    if (_eventEmitter) {
      static_cast<const BskyRefreshControlEventEmitter &>(*_eventEmitter).onRefresh({});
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
  CGFloat pull = [self pullDistance];
  /*
   * Changing the inset here rather than in didEndDragging means it's in place before UIKit works out where the content
   * should bounce back to, so the release is one continuous native bounce.
   */
  if (_closeLink) {
    [self didClose];
  } else if (_refreshing && _heldInset != BskyRefreshControlPullDistance) {
    [self setHeldInset:BskyRefreshControlPullDistance];
  } else {
    return;
  }
  /*
   * Setting a target replaces the bounce with a direct animation that loses the momentum of the pull, so it's only for
   * releases that could otherwise come to rest partway into the gap. Flings up the list are left alone.
   */
  CGFloat naturalPull = pull - velocity.y * kDecelerationDistance;
  BOOL mayStopInGap = velocity.y > 0 || naturalPull < _heldInset;
  if (mayStopInGap && targetContentOffset->y <= [self restingOffset] + 0.5) {
    targetContentOffset->y = [self restingOffset] - _heldInset;
  }
}

@end

/*
 * VoiceOver's scroll gesture refreshes when the list is already at the top, but it does that by looking for a
 * UIRefreshControl. It asks this view first, so the refresh control gets a chance to handle it here.
 */
@implementation RCTScrollViewComponentView (BskyRefreshControl)

- (BOOL)accessibilityScroll:(UIAccessibilityScrollDirection)direction
{
  if ([[BskyRefreshControl refreshControlInView:self.containerView] accessibilityScroll:direction]) return YES;
  return [super accessibilityScroll:direction];
}

@end
