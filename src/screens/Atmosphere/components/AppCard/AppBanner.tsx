import {useState} from 'react'
import {View} from 'react-native'
import {Image} from 'expo-image'

import {atoms as a, useTheme} from '#/alf'
import {AtmosphereDialogHeaderBackground} from '#/components/atmosphere/AtmosphereDialogHeaderBackground'

/** Keeps the banner's space and artwork until its image is ready. */
export function AppBanner({source}: {source?: string}) {
  return <BannerImage key={source ?? 'placeholder'} source={source} />
}

function BannerImage({source}: {source?: string}) {
  const t = useTheme()
  const [loaded, setLoaded] = useState(false)

  return (
    <View
      style={[
        a.relative,
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        t.atoms.bg_contrast_25,
        {aspectRatio: 2.15},
      ]}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      {!loaded && <AtmosphereDialogHeaderBackground fadeDots={false} />}
      {source ? (
        <Image
          source={source}
          contentFit="cover"
          style={[a.absolute, a.inset_0, {opacity: loaded ? 1 : 0}]}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(false)}
          accessible={false}
        />
      ) : undefined}
    </View>
  )
}
