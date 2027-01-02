#import "BskyRefreshSpinner.h"

static NSString *const kRotation = @"transform.rotation.z";
static const CGFloat kSize = 20.0;
static const CGFloat kSpokeWidth = 8.0 / 3.0;
static const CGFloat kSpokeLength = 20.0 / 3.0;
static const NSUInteger kSpokeCount = 8;
static const CGFloat kPulledAlpha = 0.85;
static const CGFloat kSettledAlphas[kSpokeCount] = {0.27, 0.27, 0.27, 0.27, 0.42, 0.56, 0.71, 0.85};
// Slightly less than 180 degrees, so that it always turns clockwise and reads back as a positive angle
static const CGFloat kTurnAngle = M_PI - 0.01;

static CGFloat GetModelValue(CALayer *layer, NSString *keyPath)
{
  return [[layer valueForKeyPath:keyPath] doubleValue];
}

static CGFloat GetCurrentValue(CALayer *layer, NSString *keyPath)
{
  return GetModelValue([layer animationForKey:keyPath] ? (layer.presentationLayer ?: layer) : layer, keyPath);
}

@implementation BskyRefreshSpinner {
  // The turn and the spin both rotate, so each needs its own layer
  UIView *_turningView;
  UIView *_spinningView;
  NSArray<UIView *> *_spokes;
  BOOL _settled;
  CGFloat _progress;
}

- (instancetype)init
{
  CGRect bounds = CGRectMake(0, 0, kSize, kSize);
  if (self = [super initWithFrame:bounds]) {
    self.userInteractionEnabled = NO;
    _turningView = [[UIView alloc] initWithFrame:bounds];
    _spinningView = [[UIView alloc] initWithFrame:bounds];
    [self addSubview:_turningView];
    [_turningView addSubview:_spinningView];

    NSMutableArray<UIView *> *spokes = [NSMutableArray new];
    CGFloat radius = (kSize - kSpokeLength) / 2;
    for (NSUInteger i = 0; i < kSpokeCount; i++) {
      CGFloat angle = 2 * M_PI * i / kSpokeCount;
      UIView *spoke = [[UIView alloc] initWithFrame:CGRectMake(0, 0, kSpokeWidth, kSpokeLength)];
      spoke.layer.cornerRadius = kSpokeWidth / 2;
      spoke.center = CGPointMake(kSize / 2 + radius * sin(angle), kSize / 2 - radius * cos(angle));
      spoke.transform = CGAffineTransformMakeRotation(angle);
      [_spinningView addSubview:spoke];
      [spokes addObject:spoke];
    }
    _spokes = spokes;
    self.color = nil;
    [self updateSpokes];
  }
  return self;
}

- (void)setColor:(UIColor *)color
{
  _color = color ?: UIColor.systemGrayColor;
  for (UIView *spoke in _spokes) {
    spoke.backgroundColor = _color;
  }
}

- (void)drawWithProgress:(CGFloat)progress
{
  _progress = MAX(0, MIN(progress, 1));
  [self updateSpokes];
}

- (void)settleWithVelocity:(CGFloat)velocity
{
  // A fast pull can skip past the last few spokes
  [self drawWithProgress:1];
  // These are UIRefreshControl's numbers
  [self setSettled:YES stiffness:MAX(5, MIN(fabs(velocity) / 1000 * 145 / 3, 150))];
}

- (void)startSpinning
{
  [self cancelFadeOut];
  if (_isSpinning) return;
  _isSpinning = YES;
  if (!_settled) {
    [self setSettled:YES stiffness:0];
  }

  NSMutableArray<NSNumber *> *angles = [NSMutableArray new];
  for (NSUInteger i = 0; i < kSpokeCount; i++) {
    [angles addObject:@(2 * M_PI * i / kSpokeCount)];
  }
  CAKeyframeAnimation *animation = [CAKeyframeAnimation animationWithKeyPath:kRotation];
  animation.values = angles;
  animation.calculationMode = kCAAnimationDiscrete;
  animation.duration = 1;
  animation.repeatCount = HUGE_VALF;
  // Otherwise it stops for good when the app is backgrounded or the view leaves the window
  animation.removedOnCompletion = NO;
  [_spinningView.layer addAnimation:animation forKey:@"spin"];
}

- (void)fadeOut
{
  // The alpha of this view itself follows the pull
  [UIView animateWithDuration:0.2
                   animations:^{
                     self->_turningView.alpha = 0;
                   }];
}

- (void)cancelFadeOut
{
  [_turningView.layer removeAnimationForKey:@"opacity"];
  _turningView.alpha = 1;
}

- (void)reset
{
  BOOL isTurning = [_turningView.layer animationForKey:kRotation] != nil;
  if (!_isSpinning && !_settled && !isTurning) return;
  _isSpinning = NO;
  [self cancelFadeOut];
  [_spinningView.layer removeAllAnimations];
  [self setSettled:NO stiffness:0];
}

- (void)updateSpokes
{
  CGFloat drawn = _settled ? kSpokeCount : _progress * kSpokeCount;
  for (NSUInteger i = 0; i < kSpokeCount; i++) {
    CGFloat alpha = _settled ? kSettledAlphas[i] : kPulledAlpha;
    _spokes[i].alpha = alpha * MAX(0, MIN(drawn - i, 1));
  }
}

// Doesn't animate if the stiffness is 0
- (void)setSettled:(BOOL)settled stiffness:(CGFloat)stiffness
{
  _settled = settled;

  CGFloat previousAngle = GetCurrentValue(_turningView.layer, kRotation);
  CGFloat previousAlphas[kSpokeCount];
  for (NSUInteger i = 0; i < kSpokeCount; i++) {
    previousAlphas[i] = GetCurrentValue(_spokes[i].layer, @"opacity");
  }

  _turningView.transform = CGAffineTransformMakeRotation(settled ? kTurnAngle : 0);
  [self updateSpokes];

  [self springLayer:_turningView.layer keyPath:kRotation from:previousAngle stiffness:stiffness];
  for (NSUInteger i = 0; i < kSpokeCount; i++) {
    [self springLayer:_spokes[i].layer keyPath:@"opacity" from:previousAlphas[i] stiffness:stiffness];
  }
}

- (void)springLayer:(CALayer *)layer keyPath:(NSString *)keyPath from:(CGFloat)from stiffness:(CGFloat)stiffness
{
  [layer removeAnimationForKey:keyPath];
  if (stiffness == 0) return;

  CASpringAnimation *animation = [CASpringAnimation animationWithKeyPath:keyPath];
  animation.stiffness = stiffness;
  animation.damping = 2 * sqrt(stiffness);
  animation.duration = animation.settlingDuration;
  // Additive, as pulling can change the alpha underneath it
  animation.additive = YES;
  animation.fromValue = @(from - GetModelValue(layer, keyPath));
  animation.toValue = @0;
  [layer addAnimation:animation forKey:keyPath];
}

@end
