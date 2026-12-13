import {useEffect, useRef, useState} from 'react'
import {Pressable, View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {formatTime} from '#/lib/media/video/formatTime'
import {clamp} from '#/lib/numbers'
import {
  useAutoplayDisabled,
  useSetSubtitlesEnabled,
  useSubtitlesEnabled,
} from '#/state/preferences'
import {atoms as a, useTheme, web} from '#/alf'
import {useIsWithinMessage} from '#/components/dms/MessageContext'
import {useFullscreen} from '#/components/hooks/useFullscreen'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {
  ArrowsDiagonalIn_Stroke2_Corner0_Rounded as ArrowsInIcon,
  ArrowsDiagonalOut_Stroke2_Corner0_Rounded as ArrowsOutIcon,
} from '#/components/icons/ArrowsDiagonal'
import {
  CC_Filled_Corner0_Rounded as CCActiveIcon,
  CC_Stroke2_Corner0_Rounded as CCInactiveIcon,
} from '#/components/icons/CC'
import {Pause_Filled_Corner0_Rounded as PauseIcon} from '#/components/icons/Pause'
import {Play_Filled_Corner0_Rounded as PlayIcon} from '#/components/icons/Play'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {IS_WEB_FIREFOX, IS_WEB_MOBILE_IOS, IS_WEB_TOUCH_DEVICE} from '#/env'
import {GifPresentationControls} from '../../GifPresentationControls'
import {TimeIndicator} from '../TimeIndicator'
import {ControlButton} from './ControlButton'
import {Scrubber} from './Scrubber'
import {useVideoElement} from './utils'
import {type ControlsProps} from './VideoControls.shared'
import {VolumeControl} from './VolumeControl'

export function Controls({
  videoRef,
  setBufferAhead,
  setSubtitles,
  hasAudio,
  active,
  setActive,
  focused,
  setFocused,
  onScreen,
  fullscreenRef,
  loading,
  hasSubtitleTrack,
  isGif,
  altText,
  updateCuePositions,
}: ControlsProps) {
  const {
    play,
    pause,
    playing,
    muted,
    changeMuted,
    togglePlayPause,
    currentTime,
    duration,
    buffering,
    error,
    canPlay,
  } = useVideoElement(videoRef)
  const t = useTheme()
  const {t: l} = useLingui()
  const subtitlesEnabled = useSubtitlesEnabled()
  const setSubtitlesEnabled = useSetSubtitlesEnabled()
  const {
    state: hovered,
    onIn: onHover,
    onOut: onEndHover,
  } = useInteractionState()
  const [isFullscreen, toggleFullscreen] = useFullscreen(fullscreenRef)
  const {state: hasFocus, onIn: onFocus, onOut: onBlur} = useInteractionState()
  const [interactingViaKeypress, setInteractingViaKeypress] = useState(false)
  const showSpinner = loading || buffering
  const {
    state: volumeHovered,
    onIn: onVolumeHover,
    onOut: onVolumeEndHover,
  } = useInteractionState()

  useEffect(() => {
    if (!interactingViaKeypress) return
    const onClick = () => setInteractingViaKeypress(false)
    document.addEventListener('click', onClick)
    return () => document.removeEventListener('click', onClick)
  }, [interactingViaKeypress])

  useEffect(() => {
    if (!isFullscreen) return
    document.documentElement.style.scrollbarGutter = 'unset'
    return () => {
      document.documentElement.style.removeProperty('scrollbar-gutter')
    }
  }, [isFullscreen])

  // pause + unfocus when another video is active
  useEffect(() => {
    if (!active) {
      pause()
      setFocused(false)
    }
  }, [active, pause, setFocused])

  // autoplay/pause based on visibility
  const isWithinMessage = useIsWithinMessage()
  const autoplayDisabled = useAutoplayDisabled() || isWithinMessage
  useEffect(() => {
    if (!active) return
    // GIFs play immediately, videos wait until onScreen
    if (onScreen || isGif) {
      if (!autoplayDisabled) play()
    } else {
      pause()
    }
  }, [onScreen, pause, active, play, autoplayDisabled, isGif])

  // buffer less when not focused
  useEffect(() => {
    setBufferAhead(focused ? 30 : 10)
  }, [setBufferAhead, focused])

  useEffect(() => {
    setSubtitles(hasSubtitleTrack && subtitlesEnabled && canPlay)
  }, [hasSubtitleTrack, subtitlesEnabled, setSubtitles, canPlay])

  // clicking on any button should focus the player, if it's not already focused
  const drawFocus = () => {
    if (!active) setActive()
    setFocused(true)
  }

  const onPressEmptySpace = () => {
    if (!focused) {
      drawFocus()
      if (autoplayDisabled) play()
    } else {
      togglePlayPause()
    }
  }

  const onPressPlayPause = () => {
    drawFocus()
    togglePlayPause()
  }

  const onPressSubtitles = () => {
    drawFocus()
    setSubtitlesEnabled(!subtitlesEnabled)
  }

  const onPressFullscreen = () => {
    drawFocus()
    toggleFullscreen()
  }

  const onSeek = (time: number) => {
    if (!videoRef.current) return
    // Avoid fastSeek on Firefox - it seeks video to the nearest keyframe
    // but keeps audio at the precise time, causing audio/video desync
    if (videoRef.current.fastSeek && !IS_WEB_FIREFOX) {
      videoRef.current.fastSeek(time)
    } else {
      videoRef.current.currentTime = time
    }
  }

  const playStateBeforeSeekRef = useRef(false)

  const onSeekStart = () => {
    drawFocus()
    playStateBeforeSeekRef.current = playing
    pause()
  }

  const onSeekEnd = () => {
    if (playStateBeforeSeekRef.current) play()
  }

  const seekBy = (seconds: number) => {
    const video = videoRef.current
    if (!video) return
    onSeek(clamp(video.currentTime + seconds, 0, video.duration || 0))
  }

  const [showCursor, setShowCursor] = useState(true)
  const cursorTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  // ends the touch hover state a few seconds after the finger lifts
  const hoverTimeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(
    () => () => {
      clearTimeout(cursorTimeoutRef.current)
      clearTimeout(hoverTimeoutRef.current)
    },
    [],
  )

  const onPointerMoveEmptySpace = () => {
    setShowCursor(true)
    clearTimeout(cursorTimeoutRef.current)
    cursorTimeoutRef.current = setTimeout(() => {
      setShowCursor(false)
      onEndHover()
    }, 2000)
  }
  const onPointerLeaveEmptySpace = () => {
    setShowCursor(false)
    clearTimeout(cursorTimeoutRef.current)
  }

  /*
   * These trigger the hover state. On touch, the hover state sticks around
   * for a bit after the tap, and if the controls aren't showing, the first
   * tap should *only* show the controls and not activate anything.
   */
  const onPointerDown = (evt: React.PointerEvent<HTMLDivElement>) => {
    if (evt.pointerType !== 'mouse' && !hovered) {
      evt.preventDefault()
    }
    clearTimeout(hoverTimeoutRef.current)
  }

  const onHoverWithTimeout = () => {
    onHover()
    clearTimeout(hoverTimeoutRef.current)
  }

  const onEndHoverWithTimeout = (evt: React.PointerEvent<HTMLDivElement>) => {
    if (evt.pointerType !== 'mouse') {
      clearTimeout(hoverTimeoutRef.current)
      hoverTimeoutRef.current = setTimeout(onEndHover, 3000)
    } else {
      onEndHover()
    }
  }

  const showControls =
    ((focused || autoplayDisabled) && !playing) ||
    (interactingViaKeypress ? hasFocus : hovered)

  // move subtitle cues up while the controls would cover them
  useEffect(() => {
    updateCuePositions(showControls)
  }, [showControls, updateCuePositions])

  if (isGif) {
    return (
      <GifPresentationControls
        isPlaying={playing}
        isLoading={showSpinner}
        onPress={onPressPlayPause}
        altText={altText}
      />
    )
  }

  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        display: 'flex',
        flexDirection: 'column',
      }}
      onClick={evt => {
        evt.stopPropagation()
        setInteractingViaKeypress(false)
      }}
      onPointerEnter={onHoverWithTimeout}
      onPointerMove={onHoverWithTimeout}
      onPointerLeave={onEndHoverWithTimeout}
      onPointerDown={onPointerDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={() => setInteractingViaKeypress(true)}>
      <Pressable
        accessibilityRole="button"
        onPointerEnter={onPointerMoveEmptySpace}
        onPointerMove={onPointerMoveEmptySpace}
        onPointerLeave={onPointerLeaveEmptySpace}
        accessibilityLabel={
          !focused ? l`Unmute video` : playing ? l`Pause video` : l`Play video`
        }
        accessibilityHint=""
        style={[
          a.flex_1,
          web({cursor: showCursor || !playing ? 'pointer' : 'none'}),
        ]}
        onPress={onPressEmptySpace}
      />
      {!showControls && !focused && duration > 0 && (
        <TimeIndicator time={Math.floor(duration - currentTime)} />
      )}
      <View
        style={[
          a.flex_shrink_0,
          a.w_full,
          a.px_xs,
          web({
            background:
              'linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.7))',
          }),
          {opacity: showControls ? 1 : 0},
          {transition: 'opacity 0.2s ease-in-out'},
        ]}>
        {(!volumeHovered || hasAudio === false || IS_WEB_TOUCH_DEVICE) && (
          <Scrubber
            duration={duration}
            currentTime={currentTime}
            onSeek={onSeek}
            onSeekStart={onSeekStart}
            onSeekEnd={onSeekEnd}
            seekBy={seekBy}
            togglePlayPause={togglePlayPause}
            drawFocus={drawFocus}
          />
        )}
        <View
          style={[
            a.flex_1,
            a.px_xs,
            a.pb_sm,
            a.gap_sm,
            a.flex_row,
            a.align_center,
          ]}>
          <ControlButton
            active={playing}
            activeLabel={l`Pause`}
            inactiveLabel={l`Play`}
            activeIcon={PauseIcon}
            inactiveIcon={PlayIcon}
            onPress={onPressPlayPause}
          />
          <View style={a.flex_1} />
          {Math.round(duration) > 0 && (
            <Text
              style={[
                a.px_xs,
                {color: t.palette.white, fontVariant: ['tabular-nums']},
              ]}>
              {formatTime(currentTime)} / {formatTime(duration)}
            </Text>
          )}
          {hasSubtitleTrack && (
            <ControlButton
              active={subtitlesEnabled}
              activeLabel={l`Disable captions`}
              inactiveLabel={l`Enable captions`}
              activeIcon={CCActiveIcon}
              inactiveIcon={CCInactiveIcon}
              onPress={onPressSubtitles}
            />
          )}
          {hasAudio !== false && (
            <VolumeControl
              muted={muted}
              changeMuted={changeMuted}
              hovered={volumeHovered}
              onHover={onVolumeHover}
              onEndHover={onVolumeEndHover}
              drawFocus={drawFocus}
            />
          )}
          {!IS_WEB_MOBILE_IOS && (
            <ControlButton
              active={isFullscreen}
              activeLabel={l`Exit fullscreen`}
              inactiveLabel={l`Enter fullscreen`}
              activeIcon={ArrowsInIcon}
              inactiveIcon={ArrowsOutIcon}
              onPress={onPressFullscreen}
            />
          )}
        </View>
      </View>
      {(showSpinner || error) && (
        <View
          pointerEvents="none"
          style={[a.absolute, a.inset_0, a.justify_center, a.align_center]}>
          {showSpinner && <Loader fill={t.palette.white} size="lg" />}
          {error && (
            <Text style={{color: t.palette.white}}>
              <Trans>An error occurred</Trans>
            </Text>
          )}
        </View>
      )}
    </div>
  )
}
