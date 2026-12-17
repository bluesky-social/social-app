import {useCallback} from 'react'

import type {TemporaryPushClient} from './notifications'

export function useNotificationsRegistration() {}

export function useRequestNotificationsPermission() {
  return async (
    _context: 'StartOnboarding' | 'AfterOnboarding' | 'Login' | 'Home',
  ) => {}
}

export function useGetAndRegisterPushToken() {
  return useCallback(async ({}: {} = {}) => {}, [])
}

export async function decrementBadgeCount(_by: number) {}

export async function resetBadgeCount() {}

export async function unregisterPushToken(_clients: TemporaryPushClient[]) {}
