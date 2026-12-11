import {device, useStorage} from '#/storage'

/** How the Atmosphere's Activity feed draws its cards. Inset by default. */
export function useAtmosphereCardLayout() {
  const [layout = 'inset', setLayout] = useStorage(device, [
    'atmosphereCardLayout',
  ])

  return [layout, setLayout] as const
}
