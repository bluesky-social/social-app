import {loadMediaBunny} from './mediabunny'

/** Reads video dimensions and duration in seconds without decoding the file. */
export async function readVideoMetadata(file: Blob) {
  const {INPUT_FORMATS, BlobSource, Input} = await loadMediaBunny()
  const input = new Input({
    source: new BlobSource(file),
    formats: INPUT_FORMATS,
  })

  try {
    const videoTrack = await input.getPrimaryVideoTrack()
    if (!videoTrack) throw new Error('No video track found')

    const [width, height, duration] = await Promise.all([
      videoTrack.getDisplayWidth(),
      videoTrack.getDisplayHeight(),
      input.computeDuration(),
    ])
    if (!width || !height || !Number.isFinite(duration) || duration <= 0) {
      throw new Error('Invalid video metadata')
    }

    return {width, height, duration}
  } finally {
    input.dispose()
  }
}
