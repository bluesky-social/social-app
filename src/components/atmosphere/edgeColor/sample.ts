import {Image} from 'expo-image'

import {bottomColorFromBlurhash, mainColorFromBlurhash} from './blurhash'

/**
 * The longest side, in pixels, of the copy of an image that's encoded. The
 * encoder costs a few math calls per pixel per component, so a full-size
 * banner took ~150-300 ms of CPU and a 12 MB bitmap per card; at this size
 * it's under 1 ms. Measured against the true bottom edge of real banners, it
 * is also closer than a hash of the full image, since the hash's few
 * components smooth a large image more.
 */
const SAMPLE_SIZE = 128

/**
 * A Blurhash of a small copy of an image. Loading it through `loadAsync`
 * decodes it at that size and reads the disk cache the displayed image
 * already filled, where passing the URL to `generateBlurhashAsync` downloads
 * the full image again and decodes it at full size. The native image is
 * released straight away rather than when its JS object is collected.
 */
async function blurhashOf(uri: string, components: [number, number]) {
  const image = await Image.loadAsync(uri, {
    maxWidth: SAMPLE_SIZE,
    maxHeight: SAMPLE_SIZE,
  })
  try {
    return await Image.generateBlurhashAsync(image, components)
  } finally {
    image.release()
  }
}

/**
 * The color along the bottom edge of an image, as hex, or null when it can't
 * be read. Uses the image library's Blurhash encoder, which is the only way
 * to read an image's pixels on native without another dependency.
 */
export async function sampleImageEdgeColor(uri: string) {
  const hash = await blurhashOf(uri, [1, 6])
  return (hash && bottomColorFromBlurhash(hash)) || null
}

/**
 * Enough detail to tell a logo's areas of color apart. Fewer components
 * blur them into one another before the main one can be picked.
 */
const TINT_COMPONENTS: [number, number] = [6, 6]

/**
 * An image's main color, as hex, or null when it can't be read. See
 * `mainColorFromPixels`.
 */
export async function sampleImageMainColor(uri: string) {
  const hash = await blurhashOf(uri, TINT_COMPONENTS)
  return (hash && mainColorFromBlurhash(hash)) || null
}
