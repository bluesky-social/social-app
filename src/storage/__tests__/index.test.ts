import {afterEach, beforeEach, expect, jest, test} from '@jest/globals'
import {act, renderHook} from '@testing-library/react-native'

import {
  clearSearchHistory,
  readSearchHistory,
  rememberSearch,
  removeSearch,
  useSearchHistory,
} from '#/screens/Search/searchHistory'
import {account, Storage} from '#/storage'

jest.mock('react-native-mmkv', () => ({
  MMKV: class MMKVMock {
    _store = new Map()
    _listeners: Set<(mockKey: string) => void> = new Set()

    set(key: string, value: unknown) {
      this._store.set(key, value)
      this._listeners.forEach(listener => listener(key))
    }

    getString(key: string) {
      return this._store.get(key)
    }

    delete(key: string) {
      return this._store.delete(key)
    }

    addOnValueChangedListener(listener: (key: string) => void) {
      this._listeners.add(listener)
      return {remove: () => this._listeners.delete(listener)}
    }
  },
}))

type Schema = {
  boo: boolean
  str: string | null
  num: number
  obj: Record<string, unknown>
}

const scope = `account`
const store = new Storage<['account'], Schema>({id: 'test'})

beforeEach(() => {
  store.removeMany([scope], ['boo', 'str', 'num', 'obj'])
})
afterEach(() => {
  jest.restoreAllMocks()
})

test('reads the raw envelope without parsing and observes changes and removal', () => {
  expect(store.getRaw([scope, 'obj'])).toBeUndefined()
  store.set([scope, 'obj'], {foo: true})
  const parse = jest.spyOn(JSON, 'parse')

  expect(store.getRaw([scope, 'obj'])).toBe('{"data":{"foo":true}}')
  store.set([scope, 'obj'], {foo: false})
  expect(store.getRaw([scope, 'obj'])).toBe('{"data":{"foo":false}}')
  store.remove([scope, 'obj'])
  expect(store.getRaw([scope, 'obj'])).toBeUndefined()
  expect(parse).not.toHaveBeenCalled()
})

test(`stores and retrieves data`, () => {
  store.set([scope, 'boo'], true)
  store.set([scope, 'str'], 'string')
  store.set([scope, 'num'], 1)
  expect(store.get([scope, 'boo'])).toEqual(true)
  expect(store.get([scope, 'str'])).toEqual('string')
  expect(store.get([scope, 'num'])).toEqual(1)
})

test(`removes data`, () => {
  store.set([scope, 'boo'], true)
  expect(store.get([scope, 'boo'])).toEqual(true)
  store.remove([scope, 'boo'])
  expect(store.get([scope, 'boo'])).toEqual(undefined)
})

test(`removes multiple keys at once`, () => {
  store.set([scope, 'boo'], true)
  store.set([scope, 'str'], 'string')
  store.set([scope, 'num'], 1)
  store.removeMany([scope], ['boo', 'str', 'num'])
  expect(store.get([scope, 'boo'])).toEqual(undefined)
  expect(store.get([scope, 'str'])).toEqual(undefined)
  expect(store.get([scope, 'num'])).toEqual(undefined)
})

test(`concatenates keys`, () => {
  store.remove([scope, 'str'])
  store.set([scope, 'str'], 'concat')
  // @ts-expect-error accessing these properties for testing purposes only
  expect(store.store.getString(`${scope}${store.sep}str`)).toBeTruthy()
})

test(`can store falsy values`, () => {
  store.set([scope, 'str'], null)
  store.set([scope, 'num'], 0)
  expect(store.get([scope, 'str'])).toEqual(null)
  expect(store.get([scope, 'num'])).toEqual(0)
})

test(`can store objects`, () => {
  const obj = {foo: true}
  store.set([scope, 'obj'], obj)
  expect(store.get([scope, 'obj'])).toEqual(obj)
})

test('reconciles searches and profile visits made after a rollback', () => {
  const rollbackScope = 'did:plc:rollback'
  account.set([rollbackScope, 'searchTermHistory'], ['birds', 'plants'])
  account.set([rollbackScope, 'searchAccountHistory'], ['did:plc:previous'])
  rememberSearch(rollbackScope, {type: 'topic', value: 'Gardening'})

  const modernHistory = readSearchHistory(rollbackScope)
  expect(modernHistory.map(item => item.value)).toEqual([
    'Gardening',
    'did:plc:previous',
    'birds',
    'plants',
  ])

  // Only the legacy keys are modified by the older build.
  account.set([rollbackScope, 'searchTermHistory'], ['flowers', 'plants'])
  expect(readSearchHistory(rollbackScope)).toEqual([
    {type: 'term', value: 'flowers'},
    {type: 'term', value: 'plants'},
    ...modernHistory.slice(0, 2),
  ])

  account.set([rollbackScope, 'searchAccountHistory'], ['did:plc:new'])
  rememberSearch(rollbackScope, {type: 'term', value: 'seeds'})
  expect(account.get([rollbackScope, 'searchAccountHistory'])).toEqual([
    'did:plc:new',
  ])
  expect(account.get([rollbackScope, 'searchTermHistory'])).toEqual([
    'seeds',
    'flowers',
    'plants',
  ])
  expect(account.get([rollbackScope, 'searchHistory'])).toContainEqual({
    type: 'topic',
    value: 'Gardening',
  })

  account.set([rollbackScope, 'searchTermHistory'], [])
  account.set([rollbackScope, 'searchAccountHistory'], [])
  expect(readSearchHistory(rollbackScope)).toEqual([
    {type: 'topic', value: 'Gardening'},
  ])
})

test('preserves unified entries when legacy history is capped or missing', () => {
  const rollbackScope = 'did:plc:legacy-history'
  for (let i = 0; i < 7; i++) {
    rememberSearch(rollbackScope, {type: 'term', value: `term ${i}`})
  }

  expect(account.get([rollbackScope, 'searchTermHistory'])).toHaveLength(6)
  expect(readSearchHistory(rollbackScope)).toHaveLength(7)

  account.remove([rollbackScope, 'searchTermHistory'])
  expect(readSearchHistory(rollbackScope)).toHaveLength(7)
})

test('updates the mounted history after a removal and a clear', () => {
  const historyScope = 'did:plc:remove-recent'
  const term = {type: 'term', value: 'birds'} as const
  const topic = {type: 'topic', value: 'Gardening'} as const
  rememberSearch(historyScope, term)
  rememberSearch(historyScope, topic)

  const {result} = renderHook(() => useSearchHistory(historyScope))
  expect(result.current).toEqual([topic, term])

  act(() => removeSearch(historyScope, term))
  expect(result.current).toEqual([topic])

  act(() => clearSearchHistory(historyScope))
  expect(result.current).toEqual([])
})
