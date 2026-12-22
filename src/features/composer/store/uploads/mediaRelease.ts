import {safeDelete} from '#/lib/media/manip'

/**
 * Native: `compressImage` always writes a new file into the composer cache
 * directory, so the selected output is ours to delete.
 */
export function releaseCompressedImage({uri}: {uri: string}) {
  safeDelete(uri)
}

/**
 * Native: an encoded compressor output is a new temp file the worker owns.
 * The worker never passes pass-through or GIF results, which alias the source.
 */
export function releaseCompressedVideo({uri}: {uri: string}) {
  safeDelete(uri)
}

/**
 * Native: the shared `resolveGif` writes a fresh thumbnail into the composer
 * cache on every call, so the planner that requested it may delete it.
 */
export function releaseGifThumbnail({path}: {path: string}) {
  safeDelete(path)
}

/**
 * Native: the shared `imageToThumb` copies each link card thumbnail into the
 * composer cache, so the link resolver that requested it may delete it.
 */
export function releaseLinkThumbnail({path}: {path: string}) {
  safeDelete(path)
}

/**
 * Native: the metadata helper returns the source URI it was given, which the
 * caller owns, so there is nothing to release.
 */
export function releaseVideoProbeUri(_: {uri: string}) {}
