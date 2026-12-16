/*
 * The formatjs NumberFormat and PluralRules polyfills cost tens of
 * microseconds per call on Hermes, and post rows format the same small counts
 * over and over. Results only depend on the instance (locale and options are
 * fixed at construction) and the input, so we cache them per instance.
 *
 * Only finite numbers other than -0 are cached: Map keys treat -0 as 0, and
 * everything else (strings, BigInt, NaN) is rare enough to pass straight
 * through.
 */

export const MAX_ENTRIES_PER_INSTANCE = 500
const MEMOIZED = Symbol.for('bsky.memoizedIntl')

export function memoizeIntlPolyfills() {
  memoizeNumberFormat(Intl.NumberFormat)
  memoizePluralRules(Intl.PluralRules)
}

function isCacheable(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isFinite(value) && !Object.is(value, -0)
  )
}

function createMemoized<T>(compute: (value: unknown) => T) {
  const cache = new Map<number, T>()
  return (value: unknown): T => {
    if (!isCacheable(value)) return compute(value)
    let result = cache.get(value)
    if (result === undefined) {
      result = compute(value)
      if (cache.size >= MAX_ENTRIES_PER_INSTANCE) cache.clear()
      cache.set(value, result)
    }
    return result
  }
}

/**
 * Per spec, `format` is a getter that returns a function bound to the
 * instance, the same one on every access. We keep that: the getter returns one
 * memoized wrapper per instance, so `const f = nf.format; f(1)` still works.
 */
export function memoizeNumberFormat(NumberFormat: typeof Intl.NumberFormat) {
  const proto = NumberFormat.prototype as Intl.NumberFormat & {
    [MEMOIZED]?: true
  }
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'format')
  const getFormat = descriptor?.get
  if (!getFormat || proto[MEMOIZED]) return

  const wrappers = new WeakMap<object, (value: unknown) => string>()
  Object.defineProperty(proto, 'format', {
    ...descriptor,
    get(this: Intl.NumberFormat) {
      let wrapper = wrappers.get(this)
      if (!wrapper) {
        // Throws for incompatible receivers, before we touch the WeakMap
        wrapper = createMemoized<string>(getFormat.call(this))
        wrappers.set(this, wrapper)
      }
      return wrapper
    },
  })
  Object.defineProperty(proto, MEMOIZED, {value: true})
}

export function memoizePluralRules(PluralRules: typeof Intl.PluralRules) {
  const proto = PluralRules.prototype as Intl.PluralRules & {
    [MEMOIZED]?: true
  }
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'select')
  const originalSelect = descriptor?.value as
    Intl.PluralRules['select'] | undefined
  if (typeof originalSelect !== 'function' || proto[MEMOIZED]) return

  const selectors = new WeakMap<
    object,
    (value: unknown) => Intl.LDMLPluralRule
  >()
  const {select} = {
    select(this: Intl.PluralRules, value: number) {
      const memoized = selectors.get(this)
      if (memoized) return memoized(value)
      const selector = createMemoized(v =>
        originalSelect.call(this, v as number),
      )
      // Throws for incompatible receivers, before we touch the WeakMap
      const result = selector(value)
      selectors.set(this, selector)
      return result
    },
  }
  Object.defineProperty(proto, 'select', {...descriptor, value: select})
  Object.defineProperty(proto, MEMOIZED, {value: true})
}
