import {useState} from 'react'

/**
 * Caches what a query's `select` derives from each raw page, so in an infinite
 * list the pages already loaded keep their items' identity when another page
 * arrives, and their rows don't re-render. TanStack's structural sharing can't
 * do this for results holding class instances, like `ModerationUI`.
 *
 * As in `usePostFeedQuery`, everything `derive` reads besides the page goes in
 * `args`: define `derive` at module scope, so it can't close over anything
 * else, and build `args` with `useMemo`, so its identity changes exactly when
 * an input does. A page's value is derived again when `args` or the page's
 * index changes.
 *
 * The returned function is stable for the lifetime of the component.
 */
export function usePageCache<Page extends object, Args, Value>(
  derive: (page: Page, args: Args, index: number) => Value,
) {
  const [cached] = useState(() => {
    const cache = new WeakMap<Page, {args: Args; index: number; value: Value}>()
    return (page: Page, args: Args, index = 0): Value => {
      const entry = cache.get(page)
      if (entry && entry.args === args && entry.index === index) {
        return entry.value
      }
      const value = derive(page, args, index)
      cache.set(page, {args, index, value})
      return value
    }
  })
  return cached
}
