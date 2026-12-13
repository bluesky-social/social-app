import {type RefObject, useEffect, useRef, useState} from 'react'

import {logger} from '#/logger'
import {useVideoVolumeState} from '#/components/Post/Embed/VideoEmbed/VideoVolumeContext'
import {IS_WEB_SAFARI} from '#/env'

export function useVideoElement(ref: RefObject<HTMLVideoElement | null>) {
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(true)
  const [currentTime, setCurrentTime] = useState(0)
  const [volume, setVolume] = useVideoVolumeState()
  const [duration, setDuration] = useState(0)
  const [buffering, setBuffering] = useState(false)
  const [error, setError] = useState(false)
  const [canPlay, setCanPlay] = useState(false)
  const playWhenReadyRef = useRef(false)

  useEffect(() => {
    if (!ref.current) return
    ref.current.volume = volume
  }, [ref, volume])

  useEffect(() => {
    const video = ref.current
    if (!video) return

    let bufferingTimeout: ReturnType<typeof setTimeout> | undefined

    function round(num: number) {
      return Math.round(num * 100) / 100
    }

    // Initial values
    setCurrentTime(round(video.currentTime) || 0)
    setDuration(round(video.duration) || 0)
    setMuted(video.muted)
    setPlaying(!video.paused)
    setVolume(video.volume)

    const startBuffering = () => {
      clearTimeout(bufferingTimeout)
      // Delay to avoid frequent buffering state changes
      bufferingTimeout = setTimeout(() => setBuffering(true), 500)
    }
    const stopBuffering = () => {
      clearTimeout(bufferingTimeout)
      setBuffering(false)
    }

    const abortController = new AbortController()
    const listeners: Partial<
      Record<keyof HTMLMediaElementEventMap, () => void>
    > = {
      timeupdate: () => {
        setCurrentTime(round(video.currentTime) || 0)
        // HACK: Safari randomly fires `stalled` events when changing between segments
        // let's just clear the buffering state if the video is still progressing -sfn
        if (IS_WEB_SAFARI) stopBuffering()
      },
      durationchange: () => setDuration(round(video.duration) || 0),
      play: () => setPlaying(true),
      pause: () => setPlaying(false),
      volumechange: () => setMuted(video.muted),
      error: () => setError(true),
      canplay: () => {
        stopBuffering()
        setCanPlay(true)
        if (!playWhenReadyRef.current) return
        playWhenReadyRef.current = false
        playIgnoringInterrupts(video)
      },
      canplaythrough: stopBuffering,
      waiting: startBuffering,
      stalled: startBuffering,
      playing: () => {
        stopBuffering()
        setError(false)
      },
    }
    for (const [type, listener] of Object.entries(listeners)) {
      video.addEventListener(type, listener, {signal: abortController.signal})
    }

    return () => {
      abortController.abort()
      clearTimeout(bufferingTimeout)
    }
  }, [ref, setVolume])

  const play = () => {
    if (!ref.current) return
    if (ref.current.readyState < HTMLMediaElement.HAVE_FUTURE_DATA) {
      playWhenReadyRef.current = true
    } else {
      playIgnoringInterrupts(ref.current)
    }
  }

  const pause = () => {
    if (!ref.current) return
    ref.current.pause()
    playWhenReadyRef.current = false
  }

  const togglePlayPause = () => {
    if (!ref.current) return
    if (ref.current.paused) {
      play()
    } else {
      pause()
    }
  }

  const changeMuted = (newMuted: boolean | ((prev: boolean) => boolean)) => {
    if (!ref.current) return
    ref.current.muted =
      typeof newMuted === 'function' ? newMuted(ref.current.muted) : newMuted
  }

  return {
    play,
    pause,
    togglePlayPause,
    duration,
    currentTime,
    playing,
    muted,
    changeMuted,
    buffering,
    error,
    canPlay,
  }
}

/*
 * Autoplay rejections (NotAllowedError) and a pause() landing before play()
 * resolves (AbortError) are expected; anything else is worth a log.
 */
function playIgnoringInterrupts(video: HTMLVideoElement) {
  video.play().catch((err: unknown) => {
    if (
      err instanceof DOMException &&
      (err.name === 'NotAllowedError' || err.name === 'AbortError')
    ) {
      return
    }
    logger.warn('Error playing video:', {message: err})
  })
}
