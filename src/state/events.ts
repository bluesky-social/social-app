import {useEffect, useRef} from 'react'
import {EventEmitter} from 'eventemitter3'

type UnlistenFn = () => void

const emitter = new EventEmitter()

// a "soft reset" typically means scrolling to top and loading latest
// but it can depend on the screen
export function emitSoftReset() {
  emitter.emit('soft-reset')
}
export function listenSoftReset(fn: () => void): UnlistenFn {
  emitter.on('soft-reset', fn)
  return () => emitter.off('soft-reset', fn)
}

/**
 * The user opened the app from a notification push, other than a chat one.
 */
export function emitPushNotificationOpened() {
  emitter.emit('push-notification-opened')
}
export function listenPushNotificationOpened(fn: () => void): UnlistenFn {
  emitter.on('push-notification-opened', fn)
  return () => emitter.off('push-notification-opened', fn)
}

export function emitSessionDropped() {
  emitter.emit('session-dropped')
}
export function listenSessionDropped(fn: () => void): UnlistenFn {
  emitter.on('session-dropped', fn)
  return () => emitter.off('session-dropped', fn)
}

export function emitNetworkConfirmed() {
  emitter.emit('network-confirmed')
}
export function listenNetworkConfirmed(fn: () => void): UnlistenFn {
  emitter.on('network-confirmed', fn)
  return () => emitter.off('network-confirmed', fn)
}

export function emitNetworkLost() {
  emitter.emit('network-lost')
}
export function listenNetworkLost(fn: () => void): UnlistenFn {
  emitter.on('network-lost', fn)
  return () => emitter.off('network-lost', fn)
}

let postCreatedCount = 0
export function emitPostCreated() {
  postCreatedCount++
  emitter.emit('post-created')
}
export function listenPostCreated(fn: () => void): UnlistenFn {
  emitter.on('post-created', fn)
  return () => emitter.off('post-created', fn)
}
/**
 * Calls `fn` when a post is created, and catches up on any created while the
 * caller's effects were torn down, e.g. while its screen was hidden in an
 * `<Activity>` on web.
 */
export function useOnPostCreated(fn: () => void) {
  const seenCount = useRef(postCreatedCount)
  useEffect(() => {
    const handle = () => {
      seenCount.current = postCreatedCount
      fn()
    }
    if (seenCount.current !== postCreatedCount) handle()
    return listenPostCreated(handle)
  }, [fn])
}

export function emitFocusSearch() {
  emitter.emit('focus-search')
}
export function listenFocusSearch(fn: () => void): UnlistenFn {
  emitter.on('focus-search', fn)
  return () => emitter.off('focus-search', fn)
}
