import {useEffect, useState} from 'react'
import type * as tldts from 'tldts'

let loaded: typeof tldts | undefined
let loading: Promise<typeof tldts> | undefined

/**
 * Module scope because React Compiler cannot lower an `import()` expression
 * inside a component or hook body.
 */
function loadTLDs(): Promise<typeof tldts> {
  // @ts-expect-error - valid path
  loading ??= import('tldts/dist/index.cjs.min.js').then(
    (module: typeof tldts) => (loaded = module),
    (error: unknown) => {
      // Let a later mount retry the chunk download
      loading = undefined
      throw error
    },
  )
  return loading
}

/**
 * Lazily loads `tldts`, which carries a copy of the Public Suffix List, so it
 * stays out of the initial web bundle. Returns undefined until it has loaded
 * once in this session.
 */
export function useTLDs() {
  const [tlds, setTlds] = useState(loaded)

  useEffect(() => {
    // On failure callers keep their unparsed fallback
    loadTLDs().then(setTlds, () => {})
  }, [])

  return tlds
}
