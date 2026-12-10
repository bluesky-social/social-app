import {Image} from 'expo-image'

import {bottomColorFromBlurhash, tintColorFromBlurhash} from './blurhash'

/**
 * The color along the bottom edge of an image, as hex, or null when it can't
 * be read. Uses the image library's Blurhash encoder, which is the only way
 * to read an image's pixels on native without another dependency.
 */
export async function sampleImageEdgeColor(uri: string) {
  const hash = await Image.generateBlurhashAsync(uri, [1, 6])
  return (hash && bottomColorFromBlurhash(hash)) || null
}

/**
 * Enough detail to tell a logo's areas of color apart. Fewer components
 * blur them into one another before the main one can be picked.
 */
const TINT_COMPONENTS: [number, number] = [6, 6]

/**
 * A dark tint in an image's main color, as hex, or null when it can't be
 * read.
 */
export async function sampleImageTintColor(uri: string) {
  const hash = await Image.generateBlurhashAsync(uri, TINT_COMPONENTS)
  return (hash && tintColorFromBlurhash(hash)) || null
}
