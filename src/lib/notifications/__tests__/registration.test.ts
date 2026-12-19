import * as Notifications from 'expo-notifications'
import {beforeEach, expect, it, jest} from '@jest/globals'
import {renderHook} from '@testing-library/react-native'

import {useNotificationsRegistration} from '#/lib/notifications/notifications'
import {AgeAssuranceAccess} from '#/ageAssurance/types'

let mockAccount: {did: string; emailConfirmed?: boolean} | undefined
let mockAccess = AgeAssuranceAccess.Full

jest.mock('expo-notifications', () => ({
  addPushTokenListener: jest.fn(() => ({remove: jest.fn()})),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({currentAccount: mockAccount}),
  usePdsClient: () => ({}),
}))
jest.mock('#/ageAssurance', () => ({
  // A new object every render, like the real context value when data loads
  useAgeAssurance: () => ({
    Access: {Full: 'full'},
    state: {access: mockAccess},
  }),
}))
jest.mock('#/analytics', () => ({useAnalytics: () => ({})}))

const addPushTokenListener = jest.mocked(Notifications.addPushTokenListener)

beforeEach(() => {
  addPushTokenListener.mockClear()
  mockAccount = {did: 'did:plc:alice'}
  mockAccess = AgeAssuranceAccess.Full
})

it('registers once per account, not on every session or age assurance update', () => {
  const {rerender} = renderHook(() => useNotificationsRegistration())
  expect(addPushTokenListener).toHaveBeenCalledTimes(1)

  // The email check patches the account, replacing the object
  mockAccount = {did: 'did:plc:alice', emailConfirmed: true}
  rerender({})
  expect(addPushTokenListener).toHaveBeenCalledTimes(1)
})

it('registers again when age-restricted status changes', () => {
  mockAccess = AgeAssuranceAccess.Safe
  const {rerender} = renderHook(() => useNotificationsRegistration())
  expect(addPushTokenListener).toHaveBeenCalledTimes(1)

  mockAccess = AgeAssuranceAccess.Full
  rerender({})
  expect(addPushTokenListener).toHaveBeenCalledTimes(2)
})

it('registers again for a different account', () => {
  const {rerender} = renderHook(() => useNotificationsRegistration())
  mockAccount = {did: 'did:plc:bob'}
  rerender({})
  expect(addPushTokenListener).toHaveBeenCalledTimes(2)
})
