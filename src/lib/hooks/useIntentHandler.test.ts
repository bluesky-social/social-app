import {type useEffect, type useState} from 'react'
import {act, renderHook} from '@testing-library/react-native'

import {useIntentHandler} from './useIntentHandler'

const mockOpenComposer = jest.fn()
const mockLaunchUrl: {current: string | null} = {current: null}
const mockListeners = new Set<(event: {url: string}) => void>()

// Behaves like expo-linking on native, where every link the OS delivers is
// emitted to both `useLinkingURL` and `addEventListener`
jest.mock('expo-linking', () => {
  const react = jest.requireActual<{
    useEffect: typeof useEffect
    useState: typeof useState
  }>('react')
  const addEventListener = (
    _type: 'url',
    listener: (event: {url: string}) => void,
  ) => {
    mockListeners.add(listener)
    return {remove: () => mockListeners.delete(listener)}
  }
  return {
    addEventListener,
    clearInitialURL: () => {
      mockLaunchUrl.current = null
    },
    getLinkingURL: () => mockLaunchUrl.current,
    useLinkingURL: () => {
      const [url, setUrl] = react.useState(mockLaunchUrl.current)
      react.useEffect(() => {
        const subscription = addEventListener('url', event => setUrl(event.url))
        return () => {
          subscription.remove()
        }
      }, [])
      return url
    },
  }
})

jest.mock('expo-web-browser', () => ({
  dismissBrowser: jest.fn(() => Promise.resolve()),
}))
jest.mock('@bsky.app/expo-bluesky-swiss-army', () => ({
  Referrer: {getReferrerInfo: jest.fn(() => null)},
}))
jest.mock('#/env', () => ({IS_IOS: true, IS_NATIVE: true}))
jest.mock('#/lib/hooks/useOpenComposer', () => ({
  useOpenComposer: () => ({openComposer: mockOpenComposer}),
}))
jest.mock('#/state/queries/join-links', () => ({
  usePrefetchJoinLinkPreviews: () => jest.fn(),
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({hasSession: true, currentAccount: undefined}),
}))
jest.mock('#/state/shell/landing', () => ({
  useSetActiveLanding: () => jest.fn(),
}))
jest.mock('#/state/shell/logged-out', () => ({
  useLoggedOutViewControls: () => ({requestSwitchToAccount: jest.fn()}),
}))
jest.mock('#/state/util', () => ({
  useCloseAllActiveElements: () => jest.fn(),
}))
jest.mock('#/components/intents/IntentDialogs', () => ({
  useIntentDialogs: () => ({}),
}))
jest.mock('#/components/TrendingTopics', () => ({
  getTrendingTopicFeedUri: jest.fn(),
}))
jest.mock('#/analytics', () => ({useAnalytics: () => ({metric: jest.fn()})}))
jest.mock('./useOTAUpdates', () => ({
  useApplyPullRequestOTAUpdate: () => ({tryApplyUpdate: jest.fn()}),
}))

const COMPOSE_URL = 'bluesky://intent/compose?text=hello'

// Lets the handler finish, including the delay before the composer opens
async function flush() {
  await act(() => jest.advanceTimersByTimeAsync(500))
}

async function openLink(url: string) {
  act(() => {
    mockListeners.forEach(listener => listener({url}))
  })
  await flush()
}

describe('useIntentHandler', () => {
  beforeEach(() => {
    jest.useFakeTimers()
    jest.clearAllMocks()
    mockListeners.clear()
    mockLaunchUrl.current = null
  })

  afterEach(() => {
    jest.useRealTimers()
  })

  it('handles the same link every time it is opened', async () => {
    renderHook(() => useIntentHandler())

    await openLink(COMPOSE_URL)
    expect(mockOpenComposer).toHaveBeenCalledTimes(1)

    await openLink(COMPOSE_URL)
    expect(mockOpenComposer).toHaveBeenCalledTimes(2)
  })

  it('handles the launch link once, across remounts', async () => {
    mockLaunchUrl.current = 'bluesky://intent/compose?text=launch'

    const first = renderHook(() => useIntentHandler())
    await flush()
    expect(mockOpenComposer).toHaveBeenCalledTimes(1)
    first.rerender({})
    first.unmount()

    // As on an account switch, with the native module still holding the link
    mockLaunchUrl.current = 'bluesky://intent/compose?text=launch'
    renderHook(() => useIntentHandler())
    await flush()

    expect(mockOpenComposer).toHaveBeenCalledTimes(1)
  })
})
