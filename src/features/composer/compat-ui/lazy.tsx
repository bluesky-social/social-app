import {lazy, useEffect} from 'react'
import {View} from 'react-native'

import {atoms as a, web} from '#/alf'
import {Loader} from '#/components/Loader'

let loader: Promise<typeof import('./Composer')> | undefined

function load() {
  /* Forget a failed import so a later open can retry the chunk. */
  loader ??= import('./Composer').catch(error => {
    loader = undefined
    throw error
  })
  return loader
}

/**
 * The compat composer, code split while it's internal-only so the main bundle
 * doesn't carry it for everyone else.
 */
export const CompatComposePost = lazy(() =>
  load().then(m => ({default: m.ComposePost})),
)

/**
 * Starts loading the compat composer as soon as it's enabled, so opening the
 * composer doesn't wait on the chunk.
 */
export function usePreloadCompatComposer(enabled: boolean) {
  useEffect(() => {
    if (enabled) load().catch(() => {})
  }, [enabled])
}

/**
 * Suspense fallback for {@link CompatComposePost}. It only shows on the first
 * open in a session: `lazy()` caches the module once its promise resolves and
 * renders synchronously after that. The first open still suspends briefly
 * even when the chunk is preloaded, because the preload warms `load()`, not
 * the lazy wrapper's own promise. Fills the shell's container; on web the
 * card sizes to its content, so give it a body.
 */
export function CompatComposerFallback() {
  return (
    <View
      style={[
        a.flex_1,
        a.align_center,
        a.justify_center,
        web({minHeight: 300}),
      ]}>
      <Loader size="xl" />
    </View>
  )
}
