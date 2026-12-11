import {Image, type ImageProps} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'

import {atoms as a, utils} from '#/alf'

/** The shape of a link preview image, which is what articles' images are. */
export const IMAGE_ASPECT_RATIO = 1.91
/**
 * A profile banner's own shape. A card that borrows one keeps it, so the
 * banner isn't cropped and the card stays short.
 */
export const BANNER_ASPECT_RATIO = 3
/** Fades a loaded image in over the card's color, instead of popping it in. */
const IMAGE_TRANSITION = 200
/** How much of the image, from its bottom up, fades into the body. */
const IMAGE_FADE_HEIGHT = '30%'

/**
 * The card's image, filling its frame, with its bottom fading into the body
 * color below it.
 */
export function CoverImage({
  image,
  priority,
  fadeColor,
  onLoad,
}: {
  image: string
  priority: ImageProps['priority']
  /** The body color the image's bottom fades into. */
  fadeColor: string
  onLoad: () => void
}) {
  return (
    <>
      <Image
        source={{uri: image}}
        contentFit="cover"
        accessibilityIgnoresInvertColors
        loading="lazy"
        priority={priority}
        transition={IMAGE_TRANSITION}
        useAppleWebpCodec
        onLoad={onLoad}
        style={[a.absolute, a.inset_0]}
      />
      <LinearGradient
        testID="documentCoverGradient"
        pointerEvents="none"
        colors={[
          utils.alpha(fadeColor, 0),
          utils.alpha(fadeColor, 0.45),
          utils.alpha(fadeColor, 0.85),
          fadeColor,
        ]}
        locations={[0, 0.45, 0.8, 1]}
        style={[
          a.absolute,
          a.left_0,
          a.right_0,
          // Past the edge, so no line of the image shows under it.
          {bottom: -1, height: IMAGE_FADE_HEIGHT},
        ]}
      />
    </>
  )
}
