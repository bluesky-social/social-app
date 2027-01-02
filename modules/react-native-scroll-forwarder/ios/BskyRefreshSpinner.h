#import <UIKit/UIKit.h>

NS_ASSUME_NONNULL_BEGIN

/*
 * Copies the spinner in UIRefreshControl, at the small size. UIActivityIndicatorView can't be partially drawn, and always
 * starts spinning from the same angle, so there's no way to hand over to it without a jump.
 *
 * 1. Pulling draws the spokes in one by one, all equally bright.
 * 2. When the pull reaches the trigger, the spokes turn by 180 degrees and settle into the gradient of a spinner.
 * 3. At the same time, it starts spinning in steps of one spoke.
 *
 * PullSpinner.tsx is the same thing for the profile banner, so keep them in sync.
 */
@interface BskyRefreshSpinner : UIView

@property (nonatomic, strong, null_resettable) UIColor *color;
@property (nonatomic, readonly) BOOL isSpinning;

- (void)drawWithProgress:(CGFloat)progress;
// Velocity is in points per second
- (void)settleWithVelocity:(CGFloat)velocity;
- (void)startSpinning;
// Stays hidden until it's reset or starts spinning again
- (void)fadeOut;
- (void)reset;

@end

NS_ASSUME_NONNULL_END
