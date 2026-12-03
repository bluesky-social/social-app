import {useEffect, useId, useState} from 'react'
import {AccessibilityInfo, Platform} from 'react-native'
import Svg, {
  Defs,
  FeGaussianBlur,
  Filter,
  G,
  Image,
  Mask,
} from 'react-native-svg'

import {atoms as a} from '#/alf'
import {IS_ANDROID, IS_IOS} from '#/env'

/** A blurred copy of the cover, alpha-masked so it has no visible top edge. */
export function PhotoCardBlur({uri, enabled}: {uri: string; enabled: boolean}) {
  const id = useId()
  const [reduceTransparency, setReduceTransparency] = useState(false)
  /** Repaint the filtered image when its independently loaded mask arrives. */
  const [maskVersion, setMaskVersion] = useState(0)

  useEffect(() => {
    if (!IS_IOS) return
    let active = true
    void AccessibilityInfo.isReduceTransparencyEnabled().then(value => {
      if (active) setReduceTransparency(value)
    })
    const subscription = AccessibilityInfo.addEventListener(
      'reduceTransparencyChanged',
      setReduceTransparency,
    )
    return () => {
      active = false
      subscription.remove()
    }
  }, [])

  if (
    !enabled ||
    reduceTransparency ||
    (IS_ANDROID && Number(Platform.Version) < 31)
  ) {
    return null
  }

  return (
    <Svg
      testID="photoCardBlur"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      style={[a.absolute, a.inset_0]}>
      <Defs>
        <Filter id={`${id}-blur`} x="-10%" y="-10%" width="120%" height="120%">
          <FeGaussianBlur stdDeviation={8} />
        </Filter>
        <Mask id={`${id}-mask`} maskUnits="userSpaceOnUse" maskType="alpha">
          {/* A tiny alpha ramp avoids native SVG gradient-in-mask differences. */}
          <Image
            href={require('./blur-mask.png')}
            onLoad={() => setMaskVersion(version => version + 1)}
            width="100%"
            height="100%"
            preserveAspectRatio="none"
          />
        </Mask>
      </Defs>
      <G key={maskVersion} mask={`url(#${id}-mask)`}>
        <Image
          href={{uri}}
          width="100%"
          height="100%"
          preserveAspectRatio="xMidYMid slice"
          filter={`url(#${id}-blur)`}
        />
      </G>
    </Svg>
  )
}
