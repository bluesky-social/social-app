import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'
import {View} from 'react-native'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'

import {getCurrentState, useOnAppStateChange} from '#/lib/appState'
import {
  createBoundPlaybackDurationTracker,
  getVideoMediaKey,
  sendVideoWatchSegment,
} from '#/lib/media/video/feedFeedback'
import {ErrorBoundary} from '#/view/com/util/ErrorBoundary'
import {useListRowStore} from '#/view/com/util/ListRowStore'
import {atoms as a, useTheme} from '#/alf'
import {useFullscreen} from '#/components/hooks/useFullscreen'
import {ConstrainedImage} from '#/components/images/AutoSizedImage'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {
  HLSFatalError,
  HLSUnsupportedError,
  VideoEmbedInnerWeb,
  VideoNotFoundError,
} from '#/components/Post/Embed/VideoEmbed/VideoEmbedInner/VideoEmbedInnerWeb'
import {useAnalytics} from '#/analytics'
import {useVideoWatchBinding} from '#/features/feedFeedback'
import {type app} from '#/lexicons'
import {useActiveVideoWeb} from './ActiveVideoWebContext'
import * as VideoFallback from './VideoEmbedInner/VideoFallback'

const noop = () => {}

/**
 * Minimum card width for the overlay controls (play, time, CC, volume,
 * fullscreen) to fit without crowding. Narrower cards fall back to the
 * full-width pillarbox.
 */
const MIN_CARD_WIDTH = 280

type VideoEmbedProps = {
  embed: app.bsky.embed.video.View
  post?: app.bsky.feed.defs.PostView
}

export function VideoEmbed(props: VideoEmbedProps) {
  // A different post or source starts a fresh player and watch session.
  return (
    <VideoEmbedInner
      key={getVideoMediaKey({
        postUri: props.post?.uri,
        playlist: props.embed.playlist,
      })}
      {...props}
    />
  )
}

function VideoEmbedInner({embed, post}: VideoEmbedProps) {
  const t = useTheme()
  const ref = useRef<HTMLDivElement>(null)
  const {
    active: activeFromContext,
    setActive,
    sendPosition,
    currentActiveView,
  } = useActiveVideoWeb()
  const [onScreen, setOnScreen] = useState(false)
  const [meaningfullyVisible, setMeaningfullyVisible] = useState(false)
  const [isFullscreen] = useFullscreen()
  const embedState = useVideoEmbedState(embed.playlist)
  const lastKnownTime = embedState.lastKnownTime
  const ax = useAnalytics()
  const videoWatchBinding = useVideoWatchBinding()
  const videoDurationSeconds = useRef<number | undefined>(undefined)

  const isGif = embed.presentation === 'gif'
  // GIFs don't participate in the "one video at a time" system
  const active = isGif || activeFromContext
  const [durationTracker] = useState(() => {
    const tracker = createBoundPlaybackDurationTracker({
      enabled: !isGif,
      binding: videoWatchBinding,
      // The player reports its real mode before playback starts.
      mode: {muted: true, fullscreen: false, autoplay: true},
      onSegment: (segment, binding, mode) => {
        ax.metric('video:playback:duration', {
          ...segment,
          postUri: post?.uri,
          postAuthorDid: post?.author.did,
          context: 'embed',
          presentation: isGif ? 'gif' : 'video',
        })
        sendVideoWatchSegment({
          binding,
          segment,
          mode,
          context: 'embed',
          videoDurationSeconds: videoDurationSeconds.current,
        })
      },
    })
    tracker.setForeground(getCurrentState() === 'active')
    return tracker
  })

  useOnAppStateChange(state => {
    durationTracker.setForeground(state === 'active')
  })

  useEffect(() => {
    durationTracker.setActive(active && onScreen)
  }, [active, durationTracker, onScreen])

  useEffect(() => {
    durationTracker.rebind(videoWatchBinding)
  }, [durationTracker, videoWatchBinding])

  useEffect(() => {
    return () => durationTracker.flush('unmounted')
  }, [durationTracker])

  useEffect(() => {
    if (!meaningfullyVisible || !embedState.claimImpression()) return
    ax.metric('video:impression', {
      postUri: post?.uri,
      postAuthorDid: post?.author.did,
      context: 'embed',
      presentation: isGif ? 'gif' : 'video',
    })
  }, [ax, embedState, isGif, meaningfullyVisible, post?.author.did, post?.uri])

  useEffect(() => {
    if (!ref.current) return
    // paused while fullscreen - see ViewportObserver
    if (isFullscreen) return
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry) return
        setOnScreen(entry.isIntersecting)
        setMeaningfullyVisible(
          entry.isIntersecting && entry.intersectionRatio >= 0.5,
        )
        // GIFs don't send position - they don't compete to be the active video
        if (!isGif) {
          sendPosition(
            entry.boundingClientRect.y + entry.boundingClientRect.height / 2,
          )
        }
      },
      {threshold: 0.5},
    )
    observer.observe(ref.current)
    return () => observer.disconnect()
  }, [sendPosition, isFullscreen, isGif])

  const [key, setKey] = useState(0)
  const renderError = useCallback(
    (error: unknown) => (
      <VideoError embed={embed} error={error} retry={() => setKey(key + 1)} />
    ),
    [key, embed],
  )
  const getErrorMetadata = useCallback((error: Error) => {
    if (!(error instanceof HLSFatalError)) return {}
    return {
      tags: {
        hls_error_detail: error.detail,
        hls_error_type: error.type,
      },
      hls: error.diagnostics,
    }
  }, [])

  let aspectRatio: number | undefined
  const dims = embed.aspectRatio
  if (dims) {
    aspectRatio = dims.width / dims.height
    if (Number.isNaN(aspectRatio)) {
      aspectRatio = undefined
    }
  }

  let constrained: number | undefined
  if (aspectRatio !== undefined) {
    const ratio = 1 / 2 // max of 1:2 ratio in feeds
    constrained = Math.max(aspectRatio, ratio)
  }

  const [containerWidth, setContainerWidth] = useState(0)

  /*
   * Portrait videos render at their own ratio instead of pillarboxed, but
   * only when the resulting card fits the overlay controls. Videos taller
   * than 1:2 would still show bars inside a ratio-fit card, and an unknown
   * ratio can't be fit, so both keep the full-width pillarbox - a narrow
   * card with black slices down the sides looks broken (see #9371).
   */
  const cardWidth = containerWidth * Math.min(aspectRatio ?? 1, 1)
  const fullBleed =
    aspectRatio === undefined ||
    aspectRatio < 1 / 2 ||
    (containerWidth > 0 && cardWidth < MIN_CARD_WIDTH)

  const contents = (
    <div
      ref={ref}
      style={{
        display: 'flex',
        flex: 1,
        cursor: 'default',
        position: 'relative',
        backgroundColor: t.palette.black,
        backgroundImage: `url(${embed.thumbnail})`,
        backgroundSize: 'contain',
        backgroundPosition: 'center',
        backgroundRepeat: 'no-repeat',
      }}
      onClick={evt => evt.stopPropagation()}>
      {fullBleed && embed.thumbnail && (
        <>
          {/* blurred backdrop fills the bars when the video is boxed */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${embed.thumbnail})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
              filter: 'blur(32px)',
              // hide the transparent fade the blur creates at the edges
              transform: 'scale(1.2)',
            }}
          />
          {/* redraw the sharp thumbnail above the blur */}
          <div
            aria-hidden
            style={{
              position: 'absolute',
              inset: 0,
              backgroundImage: `url(${embed.thumbnail})`,
              backgroundSize: 'contain',
              backgroundPosition: 'center',
              backgroundRepeat: 'no-repeat',
            }}
          />
        </>
      )}
      <ErrorBoundary
        renderError={renderError}
        getErrorMetadata={getErrorMetadata}
        key={key}>
        <OnlyNearScreen>
          <VideoEmbedInnerWeb
            embed={embed}
            active={active}
            setActive={setActive}
            onScreen={onScreen}
            lastKnownTime={lastKnownTime}
            onPlaybackStart={autoplay => {
              if (!embedState.claimPlaybackStart()) return
              ax.metric('video:playback:start', {
                postUri: post?.uri,
                postAuthorDid: post?.author.did,
                context: 'embed',
                presentation: isGif ? 'gif' : 'video',
                autoplay,
              })
            }}
            onPlaybackProgress={(progressSeconds, durationSeconds) => {
              videoDurationSeconds.current = durationSeconds
              durationTracker.observeProgress(progressSeconds)
            }}
            onPlaybackModeChange={mode => {
              durationTracker.setMode(mode)
            }}
            onPlaybackStateChange={state => {
              durationTracker.setBuffering(state === 'buffering')
              durationTracker.setPlaying(state === 'playing')
            }}
            onPlaybackEnd={() => durationTracker.flush('ended')}
          />
        </OnlyNearScreen>
      </ErrorBoundary>
    </div>
  )

  return (
    <View
      style={[a.pt_xs]}
      onLayout={e => setContainerWidth(e.nativeEvent.layout.width)}>
      <ViewportObserver
        sendPosition={isGif ? noop : sendPosition}
        isAnyViewActive={currentActiveView !== null}>
        <ConstrainedImage
          fullBleed={fullBleed}
          aspectRatio={constrained || 1}
          // slightly smaller max height than images
          // images use 16 / 9, for reference
          minMobileAspectRatio={14 / 9}>
          {contents}
          <MediaInsetBorder />
        </ConstrainedImage>
      </ViewportObserver>
    </View>
  )
}

type VideoEmbedState = ReturnType<typeof createVideoEmbedState>

function createVideoEmbedState() {
  let impressionTracked = false
  let playbackStartTracked = false
  return {
    lastKnownTime: {current: undefined as number | undefined},
    /** True the first time it's called. */
    claimImpression() {
      if (impressionTracked) return false
      impressionTracked = true
      return true
    },
    /** True the first time it's called. */
    claimPlaybackStart() {
      if (playbackStartTracked) return false
      playbackStartTracked = true
      return true
    },
  }
}

/*
 * Kept in the list row rather than the component, so a video that the web
 * List virtualizes away and back resumes where it was and doesn't count a
 * second impression or playback start.
 */
function useVideoEmbedState(playlist: string) {
  const rowStore = useListRowStore()
  const [localState] = useState(createVideoEmbedState)
  if (!rowStore) return localState
  const key = `VideoEmbed:${playlist}`
  let state = rowStore.get(key) as VideoEmbedState | undefined
  if (!state) {
    state = createVideoEmbedState()
    rowStore.set(key, state)
  }
  return state
}

const NearScreenContext = createContext(false)
NearScreenContext.displayName = 'VideoNearScreenContext'

/**
 * How far beyond the viewport, as a fraction of its height, an embed counts as
 * near the screen and mounts its player.
 */
const NEAR_SCREEN_MARGIN = '50% 0px'

/**
 * Tracks whether the embed is near the screen, and reports its vertical centre
 * while it is so the most central video can become active.
 */
function ViewportObserver({
  children,
  sendPosition,
  isAnyViewActive,
}: {
  children: React.ReactNode
  sendPosition: (position: number) => void
  isAnyViewActive: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const [nearScreen, setNearScreen] = useState(false)
  const [isFullscreen] = useFullscreen()

  /*
   * The look-ahead comes from rootMargin, not from the observed element:
   * ancestors with overflow: hidden (like the feed row) clip the target but
   * never the root.
   *
   * Paused while any video is fullscreen. Fullscreen resizes the window, so
   * the page behind the video can reflow into another layout (e.g. mobile to
   * desktop) and move this embed offscreen. Observing that would unmount the
   * fullscreen player via OnlyNearScreen, which exits fullscreen.
   */
  useEffect(() => {
    const element = ref.current
    if (!element || isFullscreen) return
    const observer = new IntersectionObserver(
      entries => {
        const entry = entries[0]
        if (!entry) return
        setNearScreen(entry.isIntersecting)
        sendPosition(
          entry.boundingClientRect.y + entry.boundingClientRect.height / 2,
        )
      },
      {rootMargin: NEAR_SCREEN_MARGIN},
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [sendPosition, isFullscreen])

  /*
   * While near the screen, report the position as the page (or any inner
   * scroller, hence capture) scrolls, at most once per frame.
   */
  useEffect(() => {
    const element = ref.current
    if (!element || !nearScreen || isFullscreen) return
    let frame = 0
    const measure = () => {
      frame = 0
      const rect = element.getBoundingClientRect()
      sendPosition(rect.y + rect.height / 2)
    }
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure)
    }
    document.addEventListener('scroll', schedule, {
      capture: true,
      passive: true,
    })
    window.addEventListener('resize', schedule, {passive: true})
    return () => {
      document.removeEventListener('scroll', schedule, {capture: true})
      window.removeEventListener('resize', schedule)
      if (frame) cancelAnimationFrame(frame)
    }
  }, [nearScreen, isFullscreen, sendPosition])

  // In case scrolling hasn't started yet, send up the position
  useEffect(() => {
    const element = ref.current
    if (element && !isAnyViewActive) {
      const rect = element.getBoundingClientRect()
      sendPosition(rect.y + rect.height / 2)
    }
  }, [isAnyViewActive, sendPosition])

  return (
    <View
      ref={ref as unknown as React.Ref<React.ComponentRef<typeof View>>}
      style={[a.flex_1, a.flex_row]}>
      <NearScreenContext.Provider value={nearScreen}>
        {children}
      </NearScreenContext.Provider>
    </View>
  )
}

/**
 * Hides the player until the embed is near the screen. The observer wraps the
 * whole embed, while this sits inside the auto-resizing container, so the
 * state travels through context.
 */
export const OnlyNearScreen = ({children}: {children: React.ReactNode}) => {
  const nearScreen = useContext(NearScreenContext)

  return nearScreen ? children : null
}

function VideoError({
  embed,
  error,
  retry,
}: {
  embed: app.bsky.embed.video.View
  error: unknown
  retry: () => void
}) {
  const {_} = useLingui()
  const ax = useAnalytics()

  let showRetryButton = true
  let text = null
  let errorClass: string

  if (error instanceof VideoNotFoundError) {
    text = _(msg`Video not found.`)
    errorClass = 'VideoNotFoundError'
  } else if (error instanceof HLSUnsupportedError) {
    showRetryButton = false
    text = _(
      msg`This video can’t be played on your device. Your browser or system may be missing the required video codecs (H.264/AAC).`,
    )
    errorClass = 'HLSUnsupportedError'
  } else {
    text = _(msg`An error occurred while loading the video. Please try again.`)
    if (error instanceof HLSFatalError) {
      errorClass = error.detail
    } else if (error instanceof Error) {
      errorClass = error.name || 'Error'
    } else {
      errorClass = 'Unknown'
    }
  }

  const errorMessage = error instanceof Error ? error.message : String(error)
  const presentation = embed.presentation === 'gif' ? 'gif' : 'video'
  const playlist = embed.playlist
  /*
   * Fire exactly once per failure - the analytics context identity can change
   * (session/geolocation updates) while this fallback stays mounted, which
   * would otherwise re-run the effect and double-count.
   */
  const fired = useRef(false)
  useEffect(() => {
    if (fired.current) return
    fired.current = true
    ax.metric('video:playback:failed', {
      surface: 'feed',
      presentation,
      errorClass,
      errorMessage: errorMessage.slice(0, 256),
      playlist,
    })
  }, [ax, presentation, playlist, errorClass, errorMessage])

  return (
    <VideoFallback.Container>
      <VideoFallback.Text>{text}</VideoFallback.Text>
      {showRetryButton && <VideoFallback.RetryButton onPress={retry} />}
    </VideoFallback.Container>
  )
}
