import {View} from 'react-native'
import Animated, {
  Extrapolation,
  interpolate,
  type SharedValue,
  useAnimatedStyle,
  useDerivedValue,
} from 'react-native-reanimated'

import {atoms as a} from '#/alf'

// Keep in sync with BskyRefreshControl.mm
const SIZE = 20
const SPOKE_WIDTH = 8 / 3
const SPOKE_LENGTH = 20 / 3
const SPOKE_COUNT = 8
const FIRST_SPOKE_PULL = 22
const PULL_DISTANCE = 50

/**
 * The pull-to-refresh spinner before it starts spinning. The spokes are drawn
 * in one by one, with the last one landing as the pull reaches the trigger.
 */
export function PullSpokes({scrollY}: {scrollY: SharedValue<number>}) {
  // Clamped so that the spokes don't update while scrolling the page normally
  const pull = useDerivedValue(() =>
    Math.min(Math.max(-scrollY.get(), 0), PULL_DISTANCE),
  )

  return (
    <View style={{width: SIZE, height: SIZE}}>
      {Array.from({length: SPOKE_COUNT}, (_, index) => (
        <Spoke key={index} index={index} pull={pull} />
      ))}
    </View>
  )
}

function Spoke({index, pull}: {index: number; pull: SharedValue<number>}) {
  const start =
    FIRST_SPOKE_PULL +
    ((PULL_DISTANCE - FIRST_SPOKE_PULL) / SPOKE_COUNT) * index

  const animatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      pull.get(),
      [start, PULL_DISTANCE],
      [0, 0.85 - 0.08 * index],
      Extrapolation.CLAMP,
    ),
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
