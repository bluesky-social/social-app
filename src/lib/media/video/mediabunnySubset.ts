/*
 * Load this module rather than `import('mediabunny')` directly: a dynamic
 * import keeps the whole module namespace alive, which defeats tree-shaking.
 */
import {MATROSKA, MP4, QTFF, WEBM} from 'mediabunny'

export {
  BlobSource,
  BufferTarget,
  canEncodeAudio,
  canEncodeVideo,
  Conversion,
  Input,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from 'mediabunny'

/**
 * Narrower than `ALL_FORMATS` so the HLS, MPEG-TS and audio-only demuxers can
 * be tree-shaken. Files we can't parse skip compression and upload as-is.
 */
export const INPUT_FORMATS = [MP4, QTFF, WEBM, MATROSKA]
