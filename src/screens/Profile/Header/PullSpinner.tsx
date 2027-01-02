import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  ReduceMotion,
  type SharedValue,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated'

import {atoms as a} from '#/alf'

// Keep in sync with BskyRefreshControl.mm and BskyRefreshSpinner.mm
const SIZE = 20
const SPOKE_WIDTH = 8 / 3
const SPOKE_LENGTH = 20 / 3
const SPOKE_COUNT = 8
const FIRST_SPOKE_PULL = 22
const PULL_DISTANCE = 50
const DISARM_DISTANCE = 44
const PULLED_OPACITY = 0.85
const SETTLED_OPACITIES = [0.27, 0.27, 0.27, 0.27, 0.42, 0.56, 0.71, 0.85]

/**
 * How much the content moves for each point that the finger does.
 */
const RUBBER_BAND = 0.55

/**
 * A copy of the spinner in the list's own refresh control, which the header
 * covers. See BskyRefreshSpinner.h for how it works.
 */
export function PullSpinner({
  scrollY,
  isSpinning,
}: {
  scrollY: SharedValue<number>
  isSpinning: boolean
}) {
  // Clamped so that nothing updates while scrolling the page normally
  const pull = useDerivedValue(() => Math.max(-scrollY.get(), 0))
  const lastPull = useSharedValue({distance: 0, time: 0})
  const isSettled = useSharedValue(false)
  const hasSpun = useSharedValue(false)
  // 0 while being drawn in, and 1 once it's settled into a spinner
  const turn = useSharedValue(0)
  const spin = useSharedValue(0)

  useAnimatedReaction(
    () => ({distance: pull.get(), isSpinning}),
    current => {
      const time = performance.now()
      const {distance} = current

      /*
       * isSpinning is also true for fetches that didn't come from a pull, such
       * as loading more posts, so don't animate it while it's hidden.
       */
      if (current.isSpinning && distance > 0 && !hasSpun.get()) {
        hasSpun.set(true)
        if (!isSettled.get() && distance < PULL_DISTANCE) {
          isSettled.set(true)
          turn.set(1)
        }
        spin.set(0)
        spin.set(
          withRepeat(
            withTiming(SPOKE_COUNT, {
              duration: 1000,
              easing: Easing.linear,
              reduceMotion: ReduceMotion.Never,
            }),
            -1,
            false,
            undefined,
            ReduceMotion.Never,
          ),
        )
      }

      if (distance === 0) {
        if (!current.isSpinning) {
          cancelAnimation(spin)
          cancelAnimation(turn)
          spin.set(0)
          turn.set(0)
          isSettled.set(false)
          hasSpun.set(false)
        }
      } else if (!isSettled.get() && distance >= PULL_DISTANCE) {
        const last = lastPull.get()
        const velocity =
          (distance - last.distance) /
          Math.max(time - last.time, 1) /
          RUBBER_BAND
        isSettled.set(true)
        turn.set(settle(1, Math.min(Math.max((velocity * 145) / 3, 5), 150)))
      } else if (
        isSettled.get() &&
        !hasSpun.get() &&
        distance < DISARM_DISTANCE
      ) {
        isSettled.set(false)
        turn.set(settle(0, 150))
      }

      lastPull.set({distance, time})
    },
  )

  const drawn = useDerivedValue(() => {
    if (isSettled.get() || hasSpun.get()) return SPOKE_COUNT
    const progress =
      (pull.get() - FIRST_SPOKE_PULL) / (PULL_DISTANCE - FIRST_SPOKE_PULL)
    return Math.min(Math.max(progress, 0), 1) * SPOKE_COUNT
  })
  const angle = useDerivedValue(
    () => (Math.floor(spin.get()) * 360) / SPOKE_COUNT + turn.get() * 180,
  )
  const animatedStyle = useAnimatedStyle(() => ({
    /*
     * Fades out as the gap closes. That can't depend on isSpinning, as it
     * turns false slightly before the gap has fully closed.
     */
    opacity: hasSpun.get()
      ? interpolate(
          pull.get(),
          [15, PULL_DISTANCE],
          [0, 1],
          Extrapolation.CLAMP,
        )
      : 1,
    transform: [{rotate: `${angle.get()}deg`}],
  }))

  return (
    <Animated.View style={[{width: SIZE, height: SIZE}, animatedStyle]}>
      {SETTLED_OPACITIES.map((settledOpacity, index) => (
        <Spoke
          key={index}
          index={index}
          settledOpacity={settledOpacity}
          drawn={drawn}
          turn={turn}
        />
      ))}
    </Animated.View>
  )
}

function settle(toValue: number, stiffness: number) {
  'worklet'
  return withSpring(toValue, {
    mass: 1,
    stiffness,
    damping: 2 * Math.sqrt(stiffness),
    reduceMotion: ReduceMotion.Never,
  })
}

function Spoke({
  index,
  settledOpacity,
  drawn,
  turn,
}: {
  index: number
  settledOpacity: number
  drawn: SharedValue<number>
  turn: SharedValue<number>
}) {
  const animatedStyle = useAnimatedStyle(() => ({
    opacity:
      interpolate(turn.get(), [0, 1], [PULLED_OPACITY, settledOpacity]) *
      Math.min(Math.max(drawn.get() - index, 0), 1),
  }))

  return (
    <Animated.View
      style={[
        a.absolute,
        {
          top: 0,
          left: (SIZE - SPOKE_WIDTH) / 2,
          width: SPOKE_WIDTH,
          height: SPOKE_LENGTH,
          borderRadius: SPOKE_WIDTH / 2,
          backgroundColor: 'white',
          transformOrigin: [SPOKE_WIDTH / 2, SIZE / 2, 0],
          transform: [{rotate: `${(360 / SPOKE_COUNT) * index}deg`}],
        },
        animatedStyle,
      ]}
    />
  )
}
