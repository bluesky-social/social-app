import {type FeatureApiResponse, setPolyfills} from '@growthbook/growthbook'
import {afterEach, expect, it, jest} from '@jest/globals'

import * as env from '#/env'

const DAY = 24 * 60 * 60 * 1000
const cached: FeatureApiResponse = {
  dateUpdated: '2026-12-01T00:00:00Z',
  features: {demo: {defaultValue: true}},
}

const mockStorage = new Map<string, string>()
jest.mock('react-native-mmkv', () => ({
  MMKV: class {
    getString(key: string) {
      return mockStorage.get(key)
    }
    set(key: string, value: string) {
      mockStorage.set(key, value)
    }
  },
}))

afterEach(() => {
  jest.useRealTimers()
})

it('resumes on a day-old cached payload without waiting on the network', async () => {
  mockStorage.set(
    'gbFeaturesCache',
    JSON.stringify([
      [
        `${env.GROWTHBOOK_API_HOST}||${env.GROWTHBOOK_CLIENT_KEY}`,
        {
          data: cached,
          version: cached.dateUpdated,
          staleAt: new Date(Date.now() - DAY),
        },
      ],
    ]),
  )
  const fetchMock = jest.fn(() => new Promise<Response>(() => {}))
  setPolyfills({fetch: fetchMock, EventSource: undefined})
  jest.useFakeTimers()

  const {features, refresh} = await import('#/analytics/features')
  // Resolves without advancing timers, so it never waited on the timeout
  await refresh({strategy: 'prefer-low-latency'})

  expect(features.isOn('demo')).toBe(true)
  // Only the background refetch of the stale cache from `init`
  expect(fetchMock).toHaveBeenCalledTimes(1)
})
