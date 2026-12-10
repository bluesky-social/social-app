import {tintFromPixels} from './blurhash'

const EDGE_SIZE = 16
const TINT_SIZE = 24

/**
 * An image's pixels drawn at `size` square, or null when they can't be read,
 * e.g. because its host doesn't allow cross-origin reads.
 */
function readPixels(uri: string, size: number) {
  return new Promise<Uint8ClampedArray | null>(resolve => {
    const image = new window.Image()
    image.crossOrigin = 'anonymous'
    image.onerror = () => resolve(null)
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = size
        const context = canvas.getContext('2d')
        if (!context) return resolve(null)
        context.drawImage(image, 0, 0, size, size)
        resolve(context.getImageData(0, 0, size, size).data)
      } catch {
        resolve(null)
      }
    }
    image.src = uri
  })
}

/**
 * The color along the bottom edge of an image, as hex, or null when it can't
 * be read.
 */
export async function sampleImageEdgeColor(uri: string) {
  const data = await readPixels(uri, EDGE_SIZE)
  if (!data) return null
  const sum = [0, 0, 0]
  for (let i = (EDGE_SIZE - 1) * EDGE_SIZE * 4; i < data.length; i += 4) {
    sum[0] += data[i]
    sum[1] += data[i + 1]
    sum[2] += data[i + 2]
  }
  return (
    '#' +
    sum
      .map(c =>
        Math.round(c / EDGE_SIZE)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

/**
 * A dark tint in an image's main color, as hex, or null when it can't be
 * read.
 */
export async function sampleImageTintColor(uri: string) {
  const data = await readPixels(uri, TINT_SIZE)
  if (!data) return null
  const pixels: number[][] = []
  for (let i = 0; i < data.length; i += 4) {
    /* Skip clear pixels, which read as black around a logo with no backing. */
    if (data[i + 3] < 128) continue
    pixels.push([data[i], data[i + 1], data[i + 2]])
  }
  return pixels.length ? tintFromPixels(pixels) : null
}
