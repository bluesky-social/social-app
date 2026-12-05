import {type ListViewToken} from 'react-native'

import {
  buildVideoPreloadQueue,
  createVideoPreloadViewability,
  getScrollDirection,
} from './queue'

/** Each row lists its videos; an empty array is a row without any. */
type Row = string[]
const getVideos = (row: Row) => row

/** Rows 0..n-1, each with one video named after its index, e.g. `v3`. */
function videoRows(n: number): Row[] {
  return Array.from({length: n}, (_, i) => [`v${i}`])
}

describe('buildVideoPreloadQueue', () => {
  it('puts visible videos first, then ahead in the scroll direction, then one behind', () => {
    expect(
      buildVideoPreloadQueue({
        rows: videoRows(20),
        firstVisible: 5,
        lastVisible: 6,
        direction: 'down',
        getVideos,
      }),
    ).toEqual(['v5', 'v6', 'v7', 'v8', 'v9', 'v4'])
  })

  it('looks upwards when scrolling up, nearest first', () => {
    expect(
      buildVideoPreloadQueue({
        rows: videoRows(20),
        firstVisible: 10,
        lastVisible: 11,
        direction: 'up',
        getVideos,
      }),
    ).toEqual(['v10', 'v11', 'v9', 'v8', 'v7', 'v12'])
  })

  it('fills the slot behind with videos ahead when there is nothing behind', () => {
    expect(
      buildVideoPreloadQueue({
        rows: videoRows(20),
        firstVisible: 0,
        lastVisible: 0,
        direction: 'down',
        getVideos,
      }),
    ).toEqual(['v0', 'v1', 'v2', 'v3', 'v4', 'v5'])
  })

  it('keeps a row’s own video before its quoted one', () => {
    const rows: Row[] = [['own0', 'quoted0'], [], ['own2', 'quoted2']]
    expect(
      buildVideoPreloadQueue({
        rows,
        firstVisible: 0,
        lastVisible: 0,
        direction: 'down',
        getVideos,
      }),
    ).toEqual(['own0', 'quoted0', 'own2', 'quoted2'])
  })

  it('takes the nearest video behind, which is the quoted one when looking up the feed', () => {
    const rows: Row[] = [['own0', 'quoted0'], [], ['v2']]
    expect(
      buildVideoPreloadQueue({
        rows,
        firstVisible: 2,
        lastVisible: 2,
        direction: 'down',
        getVideos,
      }),
    ).toEqual(['v2', 'quoted0'])
  })

  it('dedupes videos that appear in more than one row', () => {
    const rows: Row[] = [['a'], ['a', 'b'], ['b'], ['c'], ['a']]
    expect(
      buildVideoPreloadQueue({
        rows,
        firstVisible: 1,
        lastVisible: 2,
        direction: 'down',
        getVideos,
      }),
    ).toEqual(['a', 'b', 'c'])
  })

  it('caps the queue, even if more videos are visible', () => {
    const rows: Row[] = [
      ['a', 'b', 'c'],
      ['d', 'e', 'f'],
      ['g', 'h'],
    ]
    expect(
      buildVideoPreloadQueue({
        rows,
        firstVisible: 0,
        lastVisible: 2,
        direction: 'down',
        getVideos,
        maxLength: 6,
      }),
    ).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  })

  it('skips rows without videos and stops looking ahead past the lookahead', () => {
    const rows: Row[] = [['v0'], [], [], [], ['v4'], [], ['v6']]
    expect(
      buildVideoPreloadQueue({
        rows,
        firstVisible: 0,
        lastVisible: 0,
        direction: 'down',
        getVideos,
        lookahead: 5,
      }),
    ).toEqual(['v0', 'v4'])
  })

  it('returns nothing for empty feeds and rows without videos', () => {
    expect(
      buildVideoPreloadQueue({
        rows: [],
        firstVisible: 0,
        lastVisible: 0,
        direction: 'down',
        getVideos,
      }),
    ).toEqual([])
    expect(
      buildVideoPreloadQueue({
        rows: [[], [], []],
        firstVisible: 0,
        lastVisible: 2,
        direction: 'down',
        getVideos,
      }),
    ).toEqual([])
  })

  it('clamps a visible range past the end of the rows', () => {
    expect(
      buildVideoPreloadQueue({
        rows: videoRows(3),
        firstVisible: 1,
        lastVisible: 10,
        direction: 'down',
        getVideos,
      }),
    ).toEqual(['v1', 'v2', 'v0'])
  })
})

describe('getScrollDirection', () => {
  it('compares the visible range with the previous one', () => {
    expect(
      getScrollDirection({first: 2, last: 4}, {first: 3, last: 4}, 'up'),
    ).toBe('down')
    expect(
      getScrollDirection({first: 2, last: 4}, {first: 2, last: 5}, 'up'),
    ).toBe('down')
    expect(
      getScrollDirection({first: 2, last: 4}, {first: 1, last: 4}, 'down'),
    ).toBe('up')
    expect(
      getScrollDirection({first: 2, last: 4}, {first: 2, last: 3}, 'down'),
    ).toBe('up')
  })

  it('keeps the previous direction when nothing moved', () => {
    expect(
      getScrollDirection({first: 2, last: 4}, {first: 2, last: 4}, 'up'),
    ).toBe('up')
    expect(getScrollDirection(undefined, {first: 2, last: 4}, 'down')).toBe(
      'down',
    )
  })
})

describe('createVideoPreloadViewability', () => {
  function token(rows: Row[], index: number, withIndex = true): ListViewToken {
    return {
      item: rows[index],
      key: String(index),
      index: withIndex ? index : undefined,
      isViewable: true,
    }
  }

  it('builds the queue from the visible tokens and tracks the direction', () => {
    const rows = videoRows(30)
    const onQueue = jest.fn()
    const {pair} = createVideoPreloadViewability({
      getRows: () => rows,
      getVideos,
      onQueue,
    })

    pair.onViewableItemsChanged({
      viewableItems: [token(rows, 10), token(rows, 11)],
      changed: [],
    })
    expect(onQueue).toHaveBeenLastCalledWith([
      'v10',
      'v11',
      'v12',
      'v13',
      'v14',
      'v9',
    ])

    pair.onViewableItemsChanged({
      viewableItems: [token(rows, 9), token(rows, 10)],
      changed: [],
    })
    expect(onQueue).toHaveBeenLastCalledWith([
      'v9',
      'v10',
      'v8',
      'v7',
      'v6',
      'v11',
    ])
  })

  it('finds the row of tokens that have no index', () => {
    const rows = videoRows(10)
    const onQueue = jest.fn()
    const {pair} = createVideoPreloadViewability({
      getRows: () => rows,
      getVideos,
      onQueue,
    })
    pair.onViewableItemsChanged({
      viewableItems: [token(rows, 4, false)],
      changed: [],
    })
    expect(onQueue).toHaveBeenLastCalledWith([
      'v4',
      'v5',
      'v6',
      'v7',
      'v8',
      'v3',
    ])
  })

  it('reads the current rows on refresh', () => {
    let rows: Row[] = [['a'], []]
    const onQueue = jest.fn()
    const {pair, refresh} = createVideoPreloadViewability({
      getRows: () => rows,
      getVideos,
      onQueue,
    })

    refresh()
    expect(onQueue).not.toHaveBeenCalled()

    pair.onViewableItemsChanged({
      viewableItems: [token(rows, 0)],
      changed: [],
    })
    expect(onQueue).toHaveBeenLastCalledWith(['a'])

    rows = [...rows, ['b']]
    refresh()
    expect(onQueue).toHaveBeenLastCalledWith(['a', 'b'])
  })

  it('counts any visible pixel as visible', () => {
    const {pair} = createVideoPreloadViewability({
      getRows: () => [],
      getVideos,
      onQueue: () => {},
    })
    expect(pair.viewabilityConfig).toMatchObject({
      itemVisiblePercentThreshold: 1,
      minimumViewTime: 0,
    })
  })
})
