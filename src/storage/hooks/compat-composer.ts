import {useCanUseInternalSettings} from '#/lib/hooks/useIsBskyTeam'
import {device, useStorage} from '#/storage'

/**
 * Internal setting: use the compat composer instead of the legacy one. Only
 * takes effect for accounts that can use the internal settings, so a stale
 * stored value does nothing elsewhere.
 */
export function useCompatComposerEnabled() {
  const canUse = useCanUseInternalSettings()
  const [compatComposerEnabled = false, setCompatComposerEnabled] = useStorage(
    device,
    ['compatComposerEnabled'],
  )

  return [canUse && compatComposerEnabled, setCompatComposerEnabled] as const
}
