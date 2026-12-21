import {useSyncExternalStore} from 'react'
import * as DynamicAppIcon from '@bsky.app/expo-dynamic-app-icon'

import {type AppIconId} from '#/screens/Settings/AppIconSettings/types'
import {useAppIconSets} from '#/screens/Settings/AppIconSettings/useAppIconSets'

const listeners = new Set<() => void>()
/**
 * The icon the user just picked, shown until the native call settles. iOS
 * resolves `setAppIconAsync` only after its system alert, so without this the
 * radio would lag behind the tap.
 */
let optimistic: AppIconId | null = null
let latestRequest = 0

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notify() {
  listeners.forEach(listener => listener())
}

function getSnapshot(): AppIconId {
  return optimistic ?? DynamicAppIcon.getAppIcon() ?? 'default_light'
}

export function useCurrentAppIconId() {
  return useSyncExternalStore(subscribe, getSnapshot)
}

export async function setAppIcon(id: AppIconId) {
  const request = ++latestRequest
  optimistic = id
  notify()
  try {
    if (id === 'default_light') {
      await DynamicAppIcon.resetAppIconAsync()
    } else {
      await DynamicAppIcon.setAppIconAsync(id)
    }
  } finally {
    // a later tap owns the optimistic value now
    if (request === latestRequest) optimistic = null
    notify()
  }
}

export function useCurrentAppIcon() {
  const appIconSets = useAppIconSets()
  const currentAppIcon = useCurrentAppIconId()

  return (
    appIconSets.defaults.find(i => i.id === currentAppIcon) ??
    appIconSets.core.find(i => i.id === currentAppIcon) ??
    appIconSets.defaults[0]
  )
}
