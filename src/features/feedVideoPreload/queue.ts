import {type FlatListProps, type ListViewToken} from 'react-native'

export type ViewabilityConfigCallbackPair = NonNullable<
  FlatListProps<unknown>['viewabilityConfigCallbackPairs']
>[number]

export type ScrollDirection = 'down' | 'up'

/** How many URLs the queue holds at most. Native decides how many it uses. */
export const MAX_QUEUE_LENGTH = 6
/** How many rows past the visible ones to look for videos. */
export const LOOKAHEAD_ROWS = 20

/**
 * Builds the ranked preload queue for a feed: videos in the visible rows
 * first, top to bottom, then the next ones in the scroll direction (nearest
 * first), then one video behind. Deduped and capped.
 */
export function buildVideoPreloadQueue<Row>({
  rows,
  firstVisible,
  lastVisible,
  direction,
  getVideos,
  maxLength = MAX_QUEUE_LENGTH,
  lookahead = LOOKAHEAD_ROWS,
}: {
  rows: readonly Row[]
  firstVisible: number
  lastVisible: number
  direction: ScrollDirection
  /** The row's video URLs in on-screen order. */
  getVideos: (row: Row) => readonly string[]
  maxLength?: number
  lookahead?: number
}): string[] {
  const queue: string[] = []
  const seen = new Set<string>()
  const add = (url: string, limit: number) => {
    if (queue.length >= limit || seen.has(url)) return
    seen.add(url)
    queue.push(url)
  }
  const first = Math.max(0, firstVisible)
  const last = Math.min(rows.length - 1, lastVisible)
  if (rows.length === 0 || first > last) return queue

  for (let i = first; i <= last; i++) {
    for (const url of getVideos(rows[i])) add(url, maxLength)
  }

  const step = direction === 'down' ? 1 : -1
  const aheadStart = direction === 'down' ? last + 1 : first - 1
  const behindStart = direction === 'down' ? first - 1 : last + 1

  // Keep a slot for the video behind, if there is one.
  const behind = findVideoBehind({
    rows,
    start: behindStart,
    step: -step,
    lookahead,
    getVideos,
    skip: seen,
  })
  const aheadLimit = behind ? maxLength - 1 : maxLength
  for (
    let i = aheadStart, n = 0;
    i >= 0 && i < rows.length && n < lookahead && queue.length < aheadLimit;
    i += step, n++
  ) {
    for (const url of getVideos(rows[i])) add(url, aheadLimit)
  }

  if (behind) add(behind, maxLength)
  return queue
}

function findVideoBehind<Row>({
  rows,
  start,
  step,
  lookahead,
  getVideos,
  skip,
}: {
  rows: readonly Row[]
  start: number
  step: number
  lookahead: number
  getVideos: (row: Row) => readonly string[]
  skip: ReadonlySet<string>
}): string | undefined {
  for (
    let i = start, n = 0;
    i >= 0 && i < rows.length && n < lookahead;
    i += step, n++
  ) {
    const videos = getVideos(rows[i])
    // Nearest to the visible rows first.
    const ordered = step > 0 ? videos : [...videos].reverse()
    const url = ordered.find(u => !skip.has(u))
    if (url) return url
  }
  return undefined
}

/**
 * Compares the visible range with the previous one. An unchanged range keeps
 * the previous direction.
 */
export function getScrollDirection(
  prev: {first: number; last: number} | undefined,
  next: {first: number; last: number},
  prevDirection: ScrollDirection,
): ScrollDirection {
  if (!prev) return prevDirection
  if (next.first > prev.first || next.last > prev.last) return 'down'
  if (next.first < prev.first || next.last < prev.last) return 'up'
  return prevDirection
}

/**
 * Creates the viewability pair that keeps a feed's preload queue up to date.
 * FlatList doesn't allow its viewability callbacks to change after mount, so
 * this reads the current rows through `getRows` rather than closing over
 * them. Any visible pixel counts, so a video peeking in at the edge is
 * treated as on screen.
 */
export function createVideoPreloadViewability<Row>({
  getRows,
  getVideos,
  onQueue,
}: {
  getRows: () => readonly Row[]
  getVideos: (row: Row) => readonly string[]
  onQueue: (urls: string[]) => void
}): {
  pair: ViewabilityConfigCallbackPair
  /** Rebuilds the queue for the last visible range, e.g. after new rows load. */
  refresh: () => void
} {
  let range: {first: number; last: number} | undefined
  let direction: ScrollDirection = 'down'

  const emit = () => {
    if (!range) return
    onQueue(
      buildVideoPreloadQueue({
        rows: getRows(),
        firstVisible: range.first,
        lastVisible: range.last,
        direction,
        getVideos,
      }),
    )
  }

  const onViewableItemsChanged = ({
    viewableItems,
  }: {
    viewableItems: ListViewToken[]
  }) => {
    const rows = getRows()
    let first = Infinity
    let last = -Infinity
    for (const token of viewableItems) {
      // Native viewability tokens may not carry the index.
      const index = token.index ?? rows.indexOf(token.item as Row)
      if (index < 0) continue
      first = Math.min(first, index)
      last = Math.max(last, index)
    }
    if (first > last) return
    const next = {first, last}
    direction = getScrollDirection(range, next, direction)
    range = next
    emit()
  }

  return {
    pair: {
      viewabilityConfig: {
        itemVisiblePercentThreshold: 1,
        minimumViewTime: 0,
        waitForInteraction: false,
      },
      onViewableItemsChanged,
    },
    refresh: emit,
  }
}
