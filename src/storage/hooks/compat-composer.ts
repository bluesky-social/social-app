import {device, useStorage} from '#/storage'

/** Developer option: use the compat composer instead of the legacy one. */
export function useCompatComposerEnabled() {
  const [compatComposerEnabled = false, setCompatComposerEnabled] = useStorage(
    device,
    ['compatComposerEnabled'],
  )

  return [compatComposerEnabled, setCompatComposerEnabled] as const
}
