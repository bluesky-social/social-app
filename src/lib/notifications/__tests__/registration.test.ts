import * as Notifications from 'expo-notifications'
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals'
import {act, renderHook} from '@testing-library/react-native'

import {PUBLIC_APPVIEW_DID} from '#/lib/constants'
import {useNotificationsRegistration} from '#/lib/notifications/notifications'
import {AgeAssuranceAccess} from '#/ageAssurance/types'
import {app} from '#/lexicons'

type MockClient = {call: jest.Mock<(...args: unknown[]) => Promise<unknown>>}

let mockAccount: {did: string; emailConfirmed?: boolean} | undefined
let mockAccess = AgeAssuranceAccess.Full
let mockClient: MockClient

jest.mock('expo-notifications', () => ({
  addPushTokenListener: jest.fn(() => ({remove: jest.fn()})),
  getPermissionsAsync: jest.fn(() => Promise.resolve({granted: true})),
  getDevicePushTokenAsync: jest.fn(),
}))
jest.mock('#/env', () => ({
  ...jest.requireActual<object>('#/env'),
  IS_NATIVE: true,
  IS_DEV: false,
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({currentAccount: mockAccount}),
  usePdsClient: () => mockClient,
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
const getDevicePushTokenAsync = jest.mocked(
  Notifications.getDevicePushTokenAsync,
)

function token(data: string): Notifications.DevicePushToken {
  return {type: 'ios', data}
}

function createClient(): MockClient {
  return {call: jest.fn(() => Promise.resolve({}))}
}

function registered(client: MockClient) {
  return client.call.mock.calls.map(([method, payload]) => {
    expect(method).toBe(app.bsky.notification.registerPush)
    return payload
  })
}

/** Settles the token lookup, then the registration debounce. */
async function flush() {
  await act(async () => {
    await jest.runAllTimersAsync()
  })
}

beforeEach(() => {
  jest.useFakeTimers()
  jest.clearAllMocks()
  mockAccount = {did: 'did:plc:alice'}
  mockAccess = AgeAssuranceAccess.Full
  mockClient = createClient()
  getDevicePushTokenAsync.mockResolvedValue(token('token-1'))
})

afterEach(() => {
  jest.useRealTimers()
})

it('registers once per account, not on every session or age assurance update', async () => {
  const {rerender} = renderHook(() => useNotificationsRegistration())
  await flush()

  // The email check patches the account, replacing the object
  mockAccount = {did: 'did:plc:alice', emailConfirmed: true}
  rerender({})
  await flush()

  expect(registered(mockClient)).toEqual([
    {
      serviceDid: PUBLIC_APPVIEW_DID,
      platform: 'ios',
      token: 'token-1',
      appId: 'xyz.blueskyweb.app',
      ageRestricted: false,
    },
  ])
})

it('registers again when age-restricted status changes', async () => {
  mockAccess = AgeAssuranceAccess.Safe
  const {rerender} = renderHook(() => useNotificationsRegistration())
  await flush()

  mockAccess = AgeAssuranceAccess.Full
  rerender({})
  await flush()

  expect(registered(mockClient)).toEqual([
    expect.objectContaining({ageRestricted: true}),
    expect.objectContaining({ageRestricted: false}),
  ])
})

it('registers again for a different account', async () => {
  const {rerender} = renderHook(() => useNotificationsRegistration())
  await flush()

  mockAccount = {did: 'did:plc:bob'}
  mockClient = createClient()
  rerender({})
  await flush()

  expect(registered(mockClient)).toHaveLength(1)
})

it('re-registers through a replaced client, dropping the old lookup', async () => {
  let resolveOldLookup!: (t: Notifications.DevicePushToken) => void
  getDevicePushTokenAsync.mockReturnValueOnce(
    new Promise(resolve => {
      resolveOldLookup = resolve
    }),
  )
  const {rerender} = renderHook(() => useNotificationsRegistration())
  const oldClient = mockClient

  // Session recovery: same DID, new client
  mockClient = createClient()
  rerender({})
  await flush()
  expect(registered(mockClient)).toEqual([
    expect.objectContaining({token: 'token-1'}),
  ])

  resolveOldLookup(token('obsolete-token'))
  await flush()

  expect(oldClient.call).not.toHaveBeenCalled()
  expect(registered(mockClient)).toHaveLength(1)
})

it('registers a rotated token', async () => {
  renderHook(() => useNotificationsRegistration())
  await flush()

  const listener = addPushTokenListener.mock.calls[0][0]
  act(() => listener(token('token-2')))
  await flush()

  expect(registered(mockClient)).toEqual([
    expect.objectContaining({token: 'token-1'}),
    expect.objectContaining({token: 'token-2'}),
  ])
})

it('retries once after a network error', async () => {
  mockClient.call
    .mockRejectedValueOnce(new TypeError('Network request failed'))
    .mockRejectedValueOnce(new TypeError('Network request failed'))
  renderHook(() => useNotificationsRegistration())
  await flush()

  expect(registered(mockClient)).toEqual([
    expect.objectContaining({token: 'token-1'}),
    expect.objectContaining({token: 'token-1'}),
  ])
})

it('drops a pending retry once a newer registration starts', async () => {
  mockClient.call.mockRejectedValueOnce(new TypeError('Network request failed'))
  const {rerender} = renderHook(() => useNotificationsRegistration())
  // Let the first attempt fail, but not the retry delay elapse
  await act(async () => {
    await jest.advanceTimersByTimeAsync(200)
  })

  mockAccess = AgeAssuranceAccess.Safe
  rerender({})
  await flush()

  expect(registered(mockClient)).toEqual([
    expect.objectContaining({ageRestricted: false}),
    expect.objectContaining({ageRestricted: true}),
  ])
})

it('drops a pending retry on logout', async () => {
  mockClient.call.mockRejectedValueOnce(new TypeError('Network request failed'))
  const {rerender} = renderHook(() => useNotificationsRegistration())
  await act(async () => {
    await jest.advanceTimersByTimeAsync(200)
  })

  mockAccount = undefined
  rerender({})
  await flush()

  expect(registered(mockClient)).toHaveLength(1)
})
