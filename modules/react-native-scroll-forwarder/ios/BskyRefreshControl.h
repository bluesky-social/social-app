#import <React/RCTCustomPullToRefreshViewProtocol.h>
#import <React/RCTViewComponentView.h>
#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

// Both how far the content is pulled to trigger a refresh, and how far it's held open while refreshing. Keeping them
// equal means the content barely moves on release.
extern const CGFloat BskyRefreshControlPullDistance;

// Velocity is in points per second
extern void BskyPlayRefreshHaptic(CGFloat velocity);

/*
 * Pull-to-refresh with a much shorter trigger than UIRefreshControl, whose threshold isn't configurable.
 *
 * Like React Native's own RefreshControl, the component view itself is never visible. It attaches a spinner to the
 * scroll view it's mounted in.
 */
@interface BskyRefreshControl : RCTViewComponentView <RCTCustomPullToRefreshViewProtocol>

+ (nullable BskyRefreshControl *)refreshControlInView:(UIView *)containerView;

// For pulls that don't come from the scroll view's own pan gesture. These don't emit onRefresh.
@property (nonatomic, assign) BOOL isForwardedPanActive;
- (void)beginRefreshing;
- (void)endRefreshing;
- (void)playThresholdHapticWithVelocity:(CGFloat)velocity;

@end

NS_ASSUME_NONNULL_END
