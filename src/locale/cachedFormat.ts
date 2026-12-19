import {type I18n} from '@lingui/core'

const MAX_ENTRIES = 2000

const caches = new WeakMap<I18n, Map<string, string>>()

/**
 * Returns `format()`, memoized by `key` until the locale or catalog of `i18n`
 * changes. `key` must capture every input to `format` other than the locale.
 *
 * Numbers and plurals go through the formatjs polyfills that `#/locale/i18n`
 * forces on native, which do BigDecimal maths on every call. Lingui already
 * reuses the `Intl` formatter instances, so it's the strings that are worth
 * caching: feeds format the same counts and relative times over and over.
 */
export function cachedFormat(
  i18n: I18n,
  key: string,
  format: () => string,
): string {
  let cache = caches.get(i18n)
  if (!cache) {
    const newCache = new Map<string, string>()
    i18n.on('change', () => newCache.clear())
    caches.set(i18n, newCache)
    cache = newCache
  }

  let value = cache.get(key)
  if (value === undefined) {
    value = format()
    if (cache.size >= MAX_ENTRIES) {
      // Maps iterate in insertion order, so this drops the oldest entry
      cache.delete(cache.keys().next().value!)
    }
    cache.set(key, value)
  }
  return value
}
