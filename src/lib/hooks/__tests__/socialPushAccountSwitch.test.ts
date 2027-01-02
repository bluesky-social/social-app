import * as Notifications from 'expo-notifications'
import {act, renderHook} from '@testing-library/react-native'

import {
  storePayloadForAccountSwitch,
  switchAccountForNotification,
  takeStoredSocialPush,
  useNotificationsHandler,
} from '../useNotificationHandler'

const mockSwitchAccount = jest.fn()
const mockClose = jest.fn()
const mockSetShowLoggedOut = jest.fn()
const mockDispatch = jest.fn()
const mockNavigate = jest.fn()
const mockNavigateToPath = jest.fn()
const mockResetToTab = jest.fn()
const mockEmitPushNotificationOpened = jest.fn()
let mockIsNavigationReady = true
let mockPendingDid: string | null = null
let mockCurrentAccount: {did: string} | undefined = {
  did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
}
let mockResponseListener: (response: Notifications.NotificationResponse) => void
const mockAccounts = [
  {did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'},
  {did: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb'},
  {did: 'did:plc:cccccccccccccccccccccccc'},
]
const mockLogger = {debug: jest.fn(), error: jest.fn()}
const mockAnalytics = {
  logger: {
    useChild: () => mockLogger,
    Context: {Notifications: 'notifications'},
  },
  metric: jest.fn(),
}

jest.mock('expo-notifications', () => ({
  DEFAULT_ACTION_IDENTIFIER: 'default',
  setNotificationHandler: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(listener => {
    mockResponseListener = listener
    return {remove: jest.fn()}
  }),
  dismissAllNotificationsAsync: jest.fn(),
  dismissNotificationAsync: jest.fn().mockResolvedValue(undefined),
  getPresentedNotificationsAsync: jest.fn().mockResolvedValue([]),
  clearLastNotificationResponse: jest.fn(),
}))
jest.mock('@lingui/react', () => ({useLingui: () => ({_: jest.fn()})}))
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({dispatch: mockDispatch}),
}))
jest.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({invalidateQueries: jest.fn()}),
}))
jest.mock('#/env', () => ({IS_ANDROID: false, IS_IOS: false}))
jest.mock('#/Navigation', () => ({
  isNavigationReady: () => mockIsNavigationReady,
  navigate: (...args: unknown[]) => mockNavigate(...args),
  navigateToPath: (...args: unknown[]) => mockNavigateToPath(...args),
  resetToTab: (...args: unknown[]) => mockResetToTab(...args),
}))
jest.mock('#/analytics', () => ({useAnalytics: () => mockAnalytics}))
jest.mock('#/lib/hooks/useAccountSwitcher', () => ({
  useAccountSwitcher: () => ({
    onPressSwitchAccount: mockSwitchAccount,
    pendingDid: mockPendingDid,
  }),
}))
jest.mock('#/lib/notifications/util', () => ({
  logger: {
    debug: (...args: unknown[]) => mockLogger.debug(...args),
    error: (...args: unknown[]) => mockLogger.error(...args),
  },
}))
jest.mock('#/lib/routes/navigation', () => ({}))
jest.mock('#/state/events', () => ({
  emitPushNotificationOpened: (...args: unknown[]) =>
    mockEmitPushNotificationOpened(...args),
}))
jest.mock('#/state/messages/current-convo-id', () => ({
  useCurrentConvoId: () => ({}),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({
    currentAccount: mockCurrentAccount,
    accounts: mockAccounts,
  }),
}))
jest.mock('#/state/shell/logged-out', () => ({
  useLoggedOutViewControls: () => ({setShowLoggedOut: mockSetShowLoggedOut}),
}))
jest.mock('#/state/util', () => ({useCloseAllActiveElements: () => mockClose}))
jest.mock('#/routes', () => ({
  router: {
    matchPath: (path: string) => ['PostThread', {path}],
  },
}))

const replyPayload = {
  reason: 'reply' as const,
  uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3reply001',
  subject: 'at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/app.bsky.feed.post/3root001',
  recipientDid: mockAccounts[1].did,
}

const verifiedPayload = {
  reason: 'verified' as const,
  uri: 'at://did:plc:verifier0000000000000000/app.bsky.graph.verification/3ver001',
  subject: 'at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
  recipientDid: mockAccounts[1].did,
}

function tapPush(
  data: Record<string, unknown>,
  date: number,
  identifier = `social-push-${date}`,
) {
  act(() => {
    mockResponseListener({
      actionIdentifier: Notifications.DEFAULT_ACTION_IDENTIFIER,
      notification: {
        date,
        request: {
          identifier,
          trigger: {type: 'push', payload: data},
          content: {data},
        },
      },
    } as unknown as Notifications.NotificationResponse)
  })
}

afterEach(() => {
  storePayloadForAccountSwitch(undefined)
  mockIsNavigationReady = true
  mockPendingDid = null
  mockCurrentAccount = mockAccounts[0]
  jest.clearAllMocks()
})

it('switches accounts instead of navigating on the wrong account when tapping a reply push', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(replyPayload, 1001)

  expect(mockClose).toHaveBeenCalledTimes(1)
  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(mockNavigateToPath).not.toHaveBeenCalled()
  expect(mockResetToTab).not.toHaveBeenCalled()
  expect(mockEmitPushNotificationOpened).not.toHaveBeenCalled()
})

it('navigates to the reply once the account switch completes and navigation is ready', () => {
  const {rerender} = renderHook(() => useNotificationsHandler())

  tapPush(replyPayload, 1002)
  expect(mockNavigateToPath).not.toHaveBeenCalled()

  mockCurrentAccount = mockAccounts[1]
  rerender({})

  expect(mockEmitPushNotificationOpened).toHaveBeenCalledTimes(1)
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply001',
  )
})

it('resets to the Notifications tab after switching accounts for a verified push', () => {
  const {rerender} = renderHook(() => useNotificationsHandler())

  tapPush(verifiedPayload, 1003)
  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(mockResetToTab).not.toHaveBeenCalled()

  mockCurrentAccount = mockAccounts[1]
  rerender({})

  expect(mockEmitPushNotificationOpened).toHaveBeenCalledTimes(1)
  expect(mockResetToTab).toHaveBeenCalledWith('Notifications')
})

it('waits until navigation is ready before consuming a stored social push', () => {
  mockIsNavigationReady = false
  storePayloadForAccountSwitch(replyPayload)
  mockCurrentAccount = mockAccounts[1]

  renderHook(() => useNotificationsHandler())
  expect(mockNavigateToPath).not.toHaveBeenCalled()

  // `onNavigationReady` drains the stored push once navigation becomes ready
  expect(takeStoredSocialPush(mockAccounts[0].did)).toBeUndefined()
  expect(takeStoredSocialPush(mockAccounts[1].did)).toEqual(replyPayload)
  expect(takeStoredSocialPush(mockAccounts[1].did)).toBeUndefined()
})

it('does not return chat or moderation payloads from takeStoredSocialPush', () => {
  storePayloadForAccountSwitch({
    reason: 'chat-message',
    convoId: 'convo-1',
    messageId: 'msg-1',
    recipientDid: mockAccounts[1].did,
  })
  expect(takeStoredSocialPush(mockAccounts[1].did)).toBeUndefined()

  storePayloadForAccountSwitch({
    reason: 'moderation-inbox',
    version: '1',
    recipientDid: mockAccounts[1].did,
    serviceDid: 'did:plc:dddddddddddddddddddddddd',
    section: 'accountStatus',
  })
  expect(takeStoredSocialPush(mockAccounts[1].did)).toBeUndefined()
})

it.each([
  {
    name: 'like',
    date: 2001,
    payload: {
      reason: 'like' as const,
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.like/3like001',
      subject:
        'at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/app.bsky.feed.post/3post001',
      recipientDid: mockAccounts[1].did,
    },
    expectedPath: '/profile/did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/post/3post001',
  },
  {
    name: 'follow',
    date: 2002,
    payload: {
      reason: 'follow' as const,
      uri: 'at://did:plc:sender000000000000000000/app.bsky.graph.follow/3fol001',
      subject: 'at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
      recipientDid: mockAccounts[1].did,
    },
    expectedPath: '/profile/did:plc:sender000000000000000000',
  },
  {
    name: 'mention',
    date: 2003,
    payload: {
      reason: 'mention' as const,
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3ment001',
      subject: '',
      recipientDid: mockAccounts[1].did,
    },
    expectedPath: '/profile/did:plc:sender000000000000000000/post/3ment001',
  },
  {
    name: 'quote',
    date: 2004,
    payload: {
      reason: 'quote' as const,
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3quot001',
      subject:
        'at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/app.bsky.feed.post/3post001',
      recipientDid: mockAccounts[1].did,
    },
    expectedPath: '/profile/did:plc:sender000000000000000000/post/3quot001',
  },
])(
  'switches accounts and routes $name push notifications to $expectedPath',
  ({date, payload, expectedPath}) => {
    const {rerender} = renderHook(() => useNotificationsHandler())

    tapPush(payload, date)
    expect(mockSwitchAccount).toHaveBeenCalledWith(
      mockAccounts[1],
      'Notification',
    )
    expect(mockNavigateToPath).not.toHaveBeenCalled()

    mockCurrentAccount = mockAccounts[1]
    rerender({})

    expect(mockNavigateToPath).toHaveBeenCalledWith(expectedPath)
  },
)

it('opens the logged-out view when the recipient account is not signed in', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {...replyPayload, recipientDid: 'did:plc:dddddddddddddddddddddddd'},
    1004,
  )

  expect(mockClose).toHaveBeenCalledTimes(1)
  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).toHaveBeenCalledWith(true)
  expect(mockNavigateToPath).not.toHaveBeenCalled()
})

it('navigates immediately when the push matches the current account', () => {
  renderHook(() => useNotificationsHandler())

  tapPush({...replyPayload, recipientDid: mockAccounts[0].did}, 1005)

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).not.toHaveBeenCalled()
  expect(mockEmitPushNotificationOpened).toHaveBeenCalledTimes(1)
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply001',
  )
})

it('falls back to current account navigation for live mention pushes without recipientDid or subject', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {
      reason: 'mention',
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3ment002',
      subject: '',
    },
    1006,
  )

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).not.toHaveBeenCalled()
  expect(mockEmitPushNotificationOpened).toHaveBeenCalledTimes(1)
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3ment002',
  )
})

it('infers recipient from subject for reply pushes without recipientDid when that account is signed in', () => {
  const {rerender} = renderHook(() => useNotificationsHandler())

  const {recipientDid: _omitted, ...liveReplyPayload} = replyPayload
  tapPush(liveReplyPayload, 1010)

  expect(mockClose).toHaveBeenCalledTimes(1)
  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(mockNavigateToPath).not.toHaveBeenCalled()
  expect(mockEmitPushNotificationOpened).not.toHaveBeenCalled()

  mockCurrentAccount = mockAccounts[1]
  rerender({})

  expect(mockEmitPushNotificationOpened).toHaveBeenCalledTimes(1)
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply001',
  )
})

it('drains a stored subject-inferred social push via takeStoredSocialPush once navigation is ready', () => {
  mockIsNavigationReady = false
  const {recipientDid: _omitted, ...liveReplyPayload} = replyPayload
  storePayloadForAccountSwitch(liveReplyPayload)
  mockCurrentAccount = mockAccounts[1]

  renderHook(() => useNotificationsHandler())
  expect(mockNavigateToPath).not.toHaveBeenCalled()

  expect(takeStoredSocialPush(undefined)).toBeUndefined()
  expect(takeStoredSocialPush(mockAccounts[0].did)).toBeUndefined()
  expect(takeStoredSocialPush(mockAccounts[1].did)).toEqual(liveReplyPayload)
  expect(takeStoredSocialPush(mockAccounts[1].did)).toBeUndefined()
})

it('does not open logged-out view when an inferred subject DID is not signed in locally', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {
      reason: 'reply',
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3reply003',
      subject:
        'at://did:plc:dddddddddddddddddddddddd/app.bsky.feed.post/3root003',
    },
    1011,
  )

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).not.toHaveBeenCalled()
  expect(mockEmitPushNotificationOpened).toHaveBeenCalledTimes(1)
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply003',
  )
})

it('does not infer recipient from subject for reasons whose subject is not recipient-owned', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {
      reason: 'subscribed-post',
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3sub001',
      subject:
        'at://did:plc:bbbbbbbbbbbbbbbbbbbbbbbb/app.bsky.feed.post/3other001',
    },
    1012,
  )

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).not.toHaveBeenCalled()
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3sub001',
  )
})

it('prefers explicit recipientDid over subject host when both are present', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {
      ...replyPayload,
      recipientDid: mockAccounts[2].did,
    },
    1013,
  )

  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[2],
    'Notification',
  )
  expect(mockNavigateToPath).not.toHaveBeenCalled()
})

it('ignores non-DID or malformed subjects when recipientDid is missing', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {
      reason: 'reply',
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3reply004',
      subject: 'at://bob.bsky.social/app.bsky.feed.post/3root004',
    },
    1014,
  )

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).not.toHaveBeenCalled()
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply004',
  )
})

it('preserves an ongoing account switch when a social push for another account is tapped', () => {
  mockPendingDid = mockAccounts[1].did
  storePayloadForAccountSwitch(replyPayload)
  renderHook(() => useNotificationsHandler())

  const otherAccountReply = {
    ...replyPayload,
    uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3reply999',
    recipientDid: mockAccounts[2].did,
  }
  tapPush(otherAccountReply, 1007)

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockNavigateToPath).not.toHaveBeenCalled()

  mockPendingDid = null
  mockCurrentAccount = mockAccounts[1]
  renderHook(() => useNotificationsHandler())
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply001',
  )
})

it('updates the stored destination when another social push for the pending account is tapped', () => {
  mockPendingDid = mockAccounts[1].did
  storePayloadForAccountSwitch(replyPayload)
  renderHook(() => useNotificationsHandler())

  const newerReply = {
    ...replyPayload,
    uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3reply002',
  }
  tapPush(newerReply, 1008)

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockNavigateToPath).not.toHaveBeenCalled()

  mockPendingDid = null
  mockCurrentAccount = mockAccounts[1]
  renderHook(() => useNotificationsHandler())
  expect(mockNavigateToPath).toHaveBeenCalledWith(
    '/profile/did:plc:sender000000000000000000/post/3reply002',
  )
})

it('handles cold-start account switching via switchAccountForNotification', () => {
  const accounts = mockAccounts as unknown as Parameters<
    typeof switchAccountForNotification
  >[0]['accounts']

  // Same account -> no switch
  expect(
    switchAccountForNotification({
      payload: {...replyPayload, recipientDid: mockAccounts[0].did},
      currentDid: mockAccounts[0].did,
      accounts,
      closeAllActiveElements: mockClose,
      onPressSwitchAccount: mockSwitchAccount,
      setShowLoggedOut: mockSetShowLoggedOut,
    }),
  ).toBe(false)
  expect(mockSwitchAccount).not.toHaveBeenCalled()

  // Missing recipientDid with empty subject -> no switch
  expect(
    switchAccountForNotification({
      payload: {
        reason: 'mention',
        uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3ment009',
        subject: '',
      },
      currentDid: mockAccounts[0].did,
      accounts,
      closeAllActiveElements: mockClose,
      onPressSwitchAccount: mockSwitchAccount,
      setShowLoggedOut: mockSetShowLoggedOut,
    }),
  ).toBe(false)

  // Missing recipientDid on reply with signed-in subject host -> switches
  const {recipientDid: _omitted, ...liveReplyPayload} = replyPayload
  expect(
    switchAccountForNotification({
      payload: liveReplyPayload,
      currentDid: mockAccounts[0].did,
      accounts,
      closeAllActiveElements: mockClose,
      onPressSwitchAccount: mockSwitchAccount,
      setShowLoggedOut: mockSetShowLoggedOut,
    }),
  ).toBe(true)
  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(takeStoredSocialPush(mockAccounts[1].did)).toEqual(liveReplyPayload)
  mockSwitchAccount.mockClear()

  // Logged out (currentDid undefined) with known account -> switches and stores
  expect(
    switchAccountForNotification({
      payload: replyPayload,
      currentDid: undefined,
      accounts,
      closeAllActiveElements: mockClose,
      onPressSwitchAccount: mockSwitchAccount,
      setShowLoggedOut: mockSetShowLoggedOut,
    }),
  ).toBe(true)
  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(takeStoredSocialPush(mockAccounts[1].did)).toEqual(replyPayload)

  // Different account not signed in locally -> opens logged-out view
  expect(
    switchAccountForNotification({
      payload: {
        ...replyPayload,
        recipientDid: 'did:plc:dddddddddddddddddddddddd',
      },
      currentDid: mockAccounts[0].did,
      accounts,
      closeAllActiveElements: mockClose,
      onPressSwitchAccount: mockSwitchAccount,
      setShowLoggedOut: mockSetShowLoggedOut,
    }),
  ).toBe(true)
  expect(mockSetShowLoggedOut).toHaveBeenCalledWith(true)
})

it('does not switch accounts for an unrecognized notification reason', () => {
  renderHook(() => useNotificationsHandler())

  tapPush(
    {
      reason: 'unknown-future-reason',
      uri: 'at://did:plc:sender000000000000000000/app.bsky.feed.post/3unknown',
      subject: '',
      recipientDid: mockAccounts[1].did,
    },
    1009,
  )

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockSetShowLoggedOut).not.toHaveBeenCalled()
  expect(mockNavigateToPath).not.toHaveBeenCalled()
})
