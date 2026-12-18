import {useEffect, useRef} from 'react'

import {useNonReactiveCallback} from '#/lib/hooks/useNonReactiveCallback'

/**
 * Calls `fn` after a commit in which `key` changed to a value other than
 * `undefined`, `null` or `false`. Unlike an effect with `key` as its
 * dependency, it doesn't call `fn` again when the effects are recreated with
 * the same key, e.g. when a web screen hidden in an `<Activity>` is shown
 * again. Use it for one-off side effects like impression analytics.
 */
export function useOnKeyChange(
  key: string | boolean | null | undefined,
  fn: () => void,
) {
  const lastKey = useRef<typeof key>(undefined)
  const run = useNonReactiveCallback(fn)
  useEffect(() => {
    if (Object.is(lastKey.current, key)) return
    lastKey.current = key
    if (key != null && key !== false) run()
  }, [key, run])
}
