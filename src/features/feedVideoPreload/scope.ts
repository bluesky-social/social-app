import {
  clearVideoScope,
  setVideoPreloadQueue,
  setVideoScopeActivationInsets,
  setVideoScopeEnabled,
} from '@bsky.app/video'

export type VideoScopeState = {
  /** The feed's screen is focused, and its page if it's in a pager. */
  isFocused: boolean
  /** The app isn't in the background. */
  isForeground: boolean
  /** Something covers the feed, e.g. the lightbox. */
  isCovered: boolean
  autoplayDisabled: boolean
  /** Covered by UI drawn over the top of the list, e.g. the Home header. */
  insetTop: number
  /** Covered by UI drawn over the bottom of the list, e.g. the bottom bar. */
  insetBottom: number
  /** The ranked queue for what's on screen, before the state above applies. */
  queue: readonly string[]
}

export type VideoScopeApi = {
  setVideoPreloadQueue: typeof setVideoPreloadQueue
  setVideoScopeEnabled: typeof setVideoScopeEnabled
  setVideoScopeActivationInsets: typeof setVideoScopeActivationInsets
  clearVideoScope: typeof clearVideoScope
}

const defaultApi: VideoScopeApi = {
  setVideoPreloadQueue,
  setVideoScopeEnabled,
  setVideoScopeActivationInsets,
  clearVideoScope,
}

/** What native assumes for a scope it hasn't heard about. */
const NATIVE_DEFAULTS = {enabled: true, insets: '0,0', queue: ''}

/**
 * Holds one feed's video scope state and sends native only what changed. A
 * plain object rather than React state, so app state, lightbox and scroll
 * changes don't re-render the feed.
 */
export function createVideoScopeController(
  scope: string,
  api: VideoScopeApi = defaultApi,
) {
  const state: VideoScopeState = {
    isFocused: true,
    isForeground: true,
    isCovered: false,
    autoplayDisabled: false,
    insetTop: 0,
    insetBottom: 0,
    queue: [],
  }
  let sent = {...NATIVE_DEFAULTS}

  const isEnabled = () =>
    state.isFocused && state.isForeground && !state.isCovered

  const sync = () => {
    const enabled = isEnabled()
    if (enabled !== sent.enabled) {
      sent.enabled = enabled
      api.setVideoScopeEnabled(scope, enabled)
    }

    const insets = `${state.insetTop},${state.insetBottom}`
    if (insets !== sent.insets) {
      sent.insets = insets
      api.setVideoScopeActivationInsets(scope, {
        top: state.insetTop,
        bottom: state.insetBottom,
      })
    }

    /*
     * A disabled scope keeps its queue: native ranks it after enabled scopes,
     * so a feed under a pushed thread keeps its parked players for the way
     * back unless memory gets tight.
     */
    const queue = state.autoplayDisabled ? [] : state.queue
    const queueKey = queue.join('\n')
    if (queueKey !== sent.queue) {
      sent.queue = queueKey
      api.setVideoPreloadQueue(scope, [...queue])
    }
  }

  return {
    scope,
    update(next: Partial<VideoScopeState>) {
      Object.assign(state, next)
      sync()
    },
    /** Drops the scope on the native side. A later `update` sends it again. */
    clear() {
      api.clearVideoScope(scope)
      sent = {...NATIVE_DEFAULTS}
    },
    isEnabled,
  }
}

export type VideoScopeController = ReturnType<typeof createVideoScopeController>
