import * as Notifications from 'expo-notifications'
import {act, renderHook} from '@testing-library/react-native'

import {
  storePayloadForAccountSwitch,
  takeStoredModerationPush,
  useNotificationsHandler,
} from '../useNotificationHandler'

const mockSwitchAccount = jest.fn()
const mockClose = jest.fn()
const mockSetShowLoggedOut = jest.fn()
const mockDispatch = jest.fn()
const mockNavigate = jest.fn()
let mockPendingDid: string | null = null
let mockResponseListener: (response: Notifications.NotificationResponse) => void
const mockAccounts = [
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
  isNavigationReady: () => true,
  navigate: (...args: unknown[]) => mockNavigate(...args),
}))
jest.mock('#/analytics', () => ({useAnalytics: () => mockAnalytics}))
jest.mock('#/lib/hooks/useAccountSwitcher', () => ({
  useAccountSwitcher: () => ({
    onPressSwitchAccount: mockSwitchAccount,
    pendingDid: mockPendingDid,
  }),
}))
jest.mock('#/lib/notifications/util', () => ({
  logger: {error: (...args: unknown[]) => mockLogger.error(...args)},
}))
jest.mock('#/lib/routes/navigation', () => ({}))
jest.mock('#/state/events', () => ({}))
jest.mock('#/state/messages/current-convo-id', () => ({
  useCurrentConvoId: () => ({}),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({
    currentAccount: {did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'},
    accounts: mockAccounts,
  }),
}))
jest.mock('#/state/shell/logged-out', () => ({
  useLoggedOutViewControls: () => ({setShowLoggedOut: mockSetShowLoggedOut}),
}))
jest.mock('#/state/util', () => ({useCloseAllActiveElements: () => mockClose}))
jest.mock('#/routes', () => ({}))

const payload = {
  reason: 'moderation-inbox' as const,
  version: '1' as const,
  recipientDid: mockAccounts[0].did,
  serviceDid: 'did:plc:dddddddddddddddddddddddd',
  section: 'reports' as const,
  reportId: '42',
}

const chatPayload = {
  reason: 'chat-message' as const,
  recipientDid: mockAccounts[1].did,
  convoId: 'conversation',
  messageId: 'message',
}

function tapPush(
  data: Record<string, unknown>,
  date: number,
  identifier = `push-${date}`,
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
  mockPendingDid = null
  jest
    .mocked(Notifications.getPresentedNotificationsAsync)
    .mockResolvedValue([])
  jest.restoreAllMocks()
  jest.clearAllMocks()
})

it('replaces a stale push and switches to the recipient of a later tap', () => {
  storePayloadForAccountSwitch(payload)
  renderHook(() => useNotificationsHandler())

  const next = {...payload, recipientDid: mockAccounts[1].did, reportId: '43'}
  tapPush(next, 101)

  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(takeStoredModerationPush(next.recipientDid)).toEqual(next)
})

it('preserves an ongoing switch when a different account receives a tap', () => {
  mockPendingDid = payload.recipientDid
  storePayloadForAccountSwitch(payload)
  renderHook(() => useNotificationsHandler())

  tapPush({...payload, recipientDid: mockAccounts[1].did}, 102)

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(takeStoredModerationPush(payload.recipientDid)).toEqual(payload)
})

it('updates the destination for another tap on the account being switched to', () => {
  mockPendingDid = payload.recipientDid
  storePayloadForAccountSwitch(payload)
  renderHook(() => useNotificationsHandler())

  const next = {...payload, reportId: '43'}
  tapPush(next, 103)

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(takeStoredModerationPush(payload.recipientDid)).toEqual(next)
})

it('switches accounts for a chat push after an abandoned moderation push', () => {
  storePayloadForAccountSwitch(payload)
  renderHook(() => useNotificationsHandler())

  tapPush(chatPayload, 104)

  expect(mockSwitchAccount).toHaveBeenCalledWith(
    mockAccounts[1],
    'Notification',
  )
  expect(mockDispatch).not.toHaveBeenCalled()
  expect(takeStoredModerationPush(payload.recipientDid)).toBeUndefined()
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith(
    'push-104',
  )
  expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled()
})

it.each([false, true])(
  'preserves moderation alerts when opening an ordinary push (iOS: %s)',
  async isIOS => {
    jest.replaceProperty(jest.requireMock('#/env'), 'IS_IOS', isIOS)
    const presented = (identifier: string, data: Record<string, unknown>) =>
      ({
        request: {
          identifier,
          trigger: {type: 'push', payload: isIOS ? data : undefined},
          content: {data: isIOS ? {} : data},
        },
      }) as unknown as Notifications.Notification
    jest
      .mocked(Notifications.getPresentedNotificationsAsync)
      .mockResolvedValue([
        presented('moderation', payload),
        presented('malformed-moderation', {reason: 'moderation-inbox'}),
        presented('ordinary', {reason: 'like'}),
        presented('unknown', {}),
      ])
    renderHook(() => useNotificationsHandler())

    await act(async () => {
      tapPush(chatPayload, isIOS ? 107 : 106, 'opened')
      await Promise.resolve()
    })
    expect(
      jest.mocked(Notifications.dismissNotificationAsync).mock.calls,
    ).toEqual([['opened'], ['ordinary']])
    expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled()
  },
)

it('keeps an ongoing moderation account switch when another account gets a chat push', () => {
  mockPendingDid = payload.recipientDid
  storePayloadForAccountSwitch(payload)
  renderHook(() => useNotificationsHandler())

  tapPush(chatPayload, 105)

  expect(mockSwitchAccount).not.toHaveBeenCalled()
  expect(mockDispatch).not.toHaveBeenCalled()
  expect(takeStoredModerationPush(payload.recipientDid)).toEqual(payload)
})

it('opens and dismisses each moderation push independently', () => {
  renderHook(() => useNotificationsHandler())
  const accountDid = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
  const report20 = {...payload, recipientDid: accountDid, reportId: '20'}
  const report21 = {...report20, reportId: '21'}
  const reversal = {...report20, section: 'subjects', subject: accountDid}
  const standing = {...report20, section: 'accountStatus'}

  tapPush(reversal, 201, 'reversal')
  tapPush(reversal, 201, 'reversal')
  tapPush(standing, 201, 'standing')
  tapPush(report20, 201, 'report-20')
  tapPush(report21, 201, 'report-21')

  expect(Notifications.dismissAllNotificationsAsync).not.toHaveBeenCalled()
  expect(
    jest.mocked(Notifications.dismissNotificationAsync).mock.calls,
  ).toEqual([['reversal'], ['standing'], ['report-20'], ['report-21']])
  expect(mockNavigate.mock.calls.map(([destination]) => destination)).toEqual([
    {
      name: 'ModerationInboxNoticeDetails',
      params: {moderationService: payload.serviceDid, subject: accountDid},
    },
    {name: 'ModerationInbox', params: {tab: 'account', status: 'open'}},
    {
      name: 'ModerationInboxReportDetails',
      params: {moderationService: payload.serviceDid, id: '20'},
    },
    {
      name: 'ModerationInboxReportDetails',
      params: {moderationService: payload.serviceDid, id: '21'},
    },
  ])
})
