import {type FeatureApiResponse} from '@growthbook/growthbook'
import {afterEach, beforeEach, expect, it, jest} from '@jest/globals'

import * as env from '#/env'

const HOUR = 60 * 60 * 1000
const cached: FeatureApiResponse = {
  dateUpdated: '2026-12-01T00:00:00Z',
  features: {demo: {defaultValue: 'cached'}},
}
const fetched: FeatureApiResponse = {
  dateUpdated: '2026-12-02T00:00:00Z',
  features: {demo: {defaultValue: 'fetched'}},
}

let mockOnAppReturn: ((appReturn: {timeAway: number}) => void) | undefined
jest.mock('#/lib/appState', () => ({
  onAnyAppReturn: (cb: (appReturn: {timeAway: number}) => void) => {
    mockOnAppReturn = cb
    return {remove() {}}
  },
}))

const mockStorage = new Map<string, string | number>()
jest.mock('react-native-mmkv', () => ({
  MMKV: class {
    getString(key: string) {
      return mockStorage.get(key)
    }
    getNumber(key: string) {
      return mockStorage.get(key)
    }
    set(key: string, value: string | number) {
      mockStorage.set(key, value)
    }
  },
}))

beforeEach(() => {
  jest.resetModules()
  mockStorage.clear()
})

afterEach(() => {
  jest.useRealTimers()
})

/**
 * Seeds the cache with a payload fetched `age` ago, and loads the module with
 * `fetch` answering after `fetchDelay` (or never).
 */
async function setup({age, fetchDelay}: {age: number; fetchDelay?: number}) {
  const now = Date.now()
  mockStorage.set('bsky_fetched_at', now - age)
  mockStorage.set(
    'gbFeaturesCache',
    JSON.stringify([
      [
        `${env.GROWTHBOOK_API_HOST}||${env.GROWTHBOOK_CLIENT_KEY}`,
        {
          data: cached,
          version: cached.dateUpdated,
          // The SDK sets this to one minute after the fetch
          staleAt: new Date(now - age + 60e3),
        },
      ],
    ]),
  )
  const fetchMock = jest.fn(
    () =>
      new Promise<Response>(resolve => {
        if (fetchDelay === undefined) return
        setTimeout(
          () => resolve(new Response(JSON.stringify(fetched))),
          fetchDelay,
        )
      }),
  )
  const {setPolyfills} = await import('@growthbook/growthbook')
  setPolyfills({fetch: fetchMock, EventSource: undefined})
  jest.useFakeTimers()
  const mod = await import('#/analytics/features')
  return {...mod, fetchMock}
}

it('resumes on a recent cached payload without waiting on the network', async () => {
  const {features, refresh, fetchMock} = await setup({age: HOUR})

  // Resolves without advancing timers, so it never waited on the timeout
  await refresh({strategy: 'prefer-low-latency'})

  expect(features.getFeatureValue('demo', '')).toBe('cached')
  // Only the background refetch of the stale cache from `init`
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('waits briefly on an older cached payload, then falls back to it', async () => {
  const {features, refresh, fetchMock} = await setup({age: 24 * HOUR})

  let resolved = false
  const done = refresh({strategy: 'prefer-low-latency'}).then(() => {
    resolved = true
  })
  await jest.advanceTimersByTimeAsync(200)
  expect(resolved).toBe(false)
  await jest.advanceTimersByTimeAsync(50)
  await done

  expect(features.getFeatureValue('demo', '')).toBe('cached')
  // Joins the background refetch from `init` rather than starting another
  expect(fetchMock).toHaveBeenCalledTimes(1)
})

it('uses a fetch that lands in time over an older cached payload', async () => {
  const {features, refresh} = await setup({age: 24 * HOUR, fetchDelay: 100})

  const done = refresh({strategy: 'prefer-low-latency'})
  await jest.advanceTimersByTimeAsync(100)
  await done

  expect(features.getFeatureValue('demo', '')).toBe('fetched')
})

it('picks up new rules on a return after 15 minutes away', async () => {
  const {features, init} = await setup({age: HOUR, fetchDelay: 0})
  await init
  // Lets the background refetch from `init` land in the cache
  await jest.advanceTimersByTimeAsync(0)
  expect(features.getFeatureValue('demo', '')).toBe('cached')

  mockOnAppReturn?.({timeAway: 10 * 60 * 1000})
  await jest.advanceTimersByTimeAsync(0)
  expect(features.getFeatureValue('demo', '')).toBe('cached')

  mockOnAppReturn?.({timeAway: 15 * 60 * 1000})
  await jest.advanceTimersByTimeAsync(0)
  expect(features.getFeatureValue('demo', '')).toBe('fetched')
})
