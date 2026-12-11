import {View} from 'react-native'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'

import {atoms as a, utils} from '#/alf'

/** The logo ghosted in the top right corner, larger than the card's top half. */
const WATERMARK = {size: 200, offset: -20, radius: 36, opacity: 0.22}
/**
 * A faint white light along the top, fading out down the card, so a flat
 * fill reads with some depth. Faint enough to keep text contrast.
 */
const SHEEN = {opacity: 0.18, reach: 0.75}

/**
 * What lies behind the card's content: the publication's logo ghosted in the
 * corner, when it has one, and a sheen along the top.
 */
export function Backdrop({
  logo,
  fill,
  onLogoLoad,
}: {
  logo?: string
  /** The card's color, which the logo fades into. */
  fill: string
  onLogoLoad: () => void
}) {
  return (
    <>
      {logo ? (
        <View
          testID="publicationCoverWatermark"
          pointerEvents="none"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[
            a.absolute,
            {
              top: WATERMARK.offset,
              right: WATERMARK.offset,
              width: WATERMARK.size,
              height: WATERMARK.size,
            },
          ]}>
          <View
            style={[
              a.absolute,
              a.inset_0,
              a.overflow_hidden,
              {
                borderRadius: WATERMARK.radius,
                opacity: WATERMARK.opacity,
                mixBlendMode: 'luminosity',
              },
            ]}>
            <Image
              source={logo}
              contentFit="cover"
              accessible={false}
              accessibilityIgnoresInvertColors
              onLoad={onLogoLoad}
              style={[a.absolute, a.inset_0]}
            />
          </View>
          {/*
           * Fades the logo's left and bottom edges into the card, so only
           * its top right corner shows. Its other two edges are off the
           * card.
           */}
          <LinearGradient
            colors={[fill, utils.alpha(fill, 0)]}
            locations={[0, 0.65]}
            start={{x: 0, y: 0}}
            end={{x: 1, y: 0}}
            style={[a.absolute, a.inset_0]}
          />
          <LinearGradient
            colors={[utils.alpha(fill, 0), fill]}
            locations={[0.35, 1]}
            style={[a.absolute, a.inset_0]}
          />
        </View>
      ) : undefined}
      <LinearGradient
        testID="publicationCoverSheen"
        pointerEvents="none"
        colors={[
          'rgba(255, 255, 255, ' + SHEEN.opacity + ')',
          'rgba(255, 255, 255, 0)',
        ]}
        locations={[0, SHEEN.reach]}
        style={[a.absolute, a.inset_0]}
      />
    </>
  )
}
