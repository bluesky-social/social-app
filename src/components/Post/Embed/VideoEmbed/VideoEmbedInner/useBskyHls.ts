import {useEffect, useEffectEvent, useRef, useState} from 'react'
import {
  createHlsPlayer,
  getBandwidthEstimate,
  type HlsError,
  type HlsPlayer,
  HlsUnsupportedError,
  setBandwidthEstimate,
  VideoNotFoundError as HlsVideoNotFoundError,
} from '@bsky.app/hls'

import * as BandwidthEstimate from './bandwidth-estimate'
import {
  HLSFatalError,
  HLSUnsupportedError,
  VideoNotFoundError,
} from './VideoEmbedInnerWeb.shared'
import {type WebPlayer} from './webPlayer'

/** Buckets details the way hls.js's error `type` does, for dashboards. */
function errorType(error: HlsError) {
  switch (error.detail) {
    case 'manifestLoadError':
    case 'levelLoadError':
    case 'fragLoadError':
      return 'networkError'
    case 'processorLoadError':
    case 'unsupported':
      return 'otherError'
    default:
      return 'mediaError'
  }
}

/**
 * Drives the video element with `@bsky.app/hls`. Does nothing unless
 * `enabled`, so it can be called alongside the hls.js hook.
 */
export function useBskyHls({
  enabled,
  playlist,
  videoRef,
  startTime,
  setError,
  setHasSubtitleTrack,
  setLoading,
  updateCuePositions,
}: {
  enabled: boolean
  playlist: string
  videoRef: React.RefObject<HTMLVideoElement | null>
  startTime: number | undefined
  setError: (error: Error | null) => void
  setHasSubtitleTrack: (has: boolean) => void
  setLoading: (loading: boolean) => void
  updateCuePositions: () => void
}): WebPlayer {
  const playerRef = useRef<HlsPlayer | undefined>(undefined)
  // Controls set these before the player exists; apply them on creation.
  const settings = useRef({bufferAhead: 10, subtitles: false})
  const [hasAudio, setHasAudio] = useState<boolean | undefined>(undefined)

  const getStartTime = useEffectEvent(() => startTime)
  const onCuesLoaded = useEffectEvent(() => updateCuePositions())

  useEffect(() => {
    const video = videoRef.current
    if (!enabled || !video) return

    // Carry over an estimate from an earlier hls.js player on this page.
    const carried = BandwidthEstimate.get()
    if (getBandwidthEstimate() === undefined && carried !== undefined) {
      setBandwidthEstimate(carried)
    }

    const player = createHlsPlayer(video, {
      src: playlist,
      loop: true,
      startTime: getStartTime(),
      bufferAhead: settings.current.bufferAhead,
      subtitles: settings.current.subtitles,
    })
    playerRef.current = player

    player.on('loading', setLoading)
    player.on('audio', setHasAudio)
    player.on('subtitles', renditions => {
      setHasSubtitleTrack(renditions.length > 0)
    })
    player.on('segment', () => {
      const estimate = getBandwidthEstimate()
      if (estimate !== undefined) BandwidthEstimate.set(estimate)
    })
    player.on('error', error => {
      if (error instanceof HlsVideoNotFoundError) {
        setError(new VideoNotFoundError())
      } else if (error instanceof HlsUnsupportedError) {
        setError(new HLSUnsupportedError())
      } else {
        setError(
          new HLSFatalError({
            detail: error.detail,
            type: errorType(error),
            cause: error,
            diagnostics: {
              player: 'bsky-hls',
              hlsError: {
                detail: error.detail,
                status: error.status,
                url: error.url,
                ...error.diagnostics,
              },
              media: {
                errorCode: video.error?.code,
                errorMessage: video.error?.message,
                readyState: video.readyState,
                networkState: video.networkState,
                currentTime: video.currentTime,
                paused: video.paused,
                ended: video.ended,
                seeking: video.seeking,
              },
              lifecycle: {documentVisibility: document.visibilityState},
              playlist,
            },
          }),
        )
      }
    })

    /*
     * The player adds <track> elements and the browser parses the VTT. `load`
     * doesn't bubble, so catch it in the capture phase on the video.
     */
    const onLoad = (e: Event) => {
      if (e.target instanceof HTMLTrackElement) onCuesLoaded()
    }
    video.addEventListener('load', onLoad, true)

    return () => {
      video.removeEventListener('load', onLoad, true)
      playerRef.current = undefined
      player.destroy()
    }
  }, [enabled, playlist, videoRef, setError, setHasSubtitleTrack, setLoading])

  return {
    loop: true,
    hasAudio,
    setBufferAhead: seconds => {
      settings.current.bufferAhead = seconds
      playerRef.current?.setBufferAhead(seconds)
    },
    setSubtitles: shown => {
      settings.current.subtitles = shown
      playerRef.current?.setSubtitles(shown)
    },
  }
}
