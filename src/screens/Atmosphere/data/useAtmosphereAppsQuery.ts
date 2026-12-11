import {useQuery} from '@tanstack/react-query'

import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient} from '#/state/session'
import {app} from '#/lexicons'

export const useAtmosphereAppsQueryRoot = 'useAtmosphereAppsQuery'
const useAtmosphereFeaturedAppsQueryRoot = 'useAtmosphereFeaturedAppsQuery'

type AppsResponse = app.bsky.unspecced.getAtmosphereApps.$OutputBody

/** An app card with the fields every app card needs. */
export type AtmosphereApp = app.bsky.unspecced.getAtmosphereApps.AppCard & {
  id: string
  title: string
}

/**
 * The apps cards can render, in server order. Every app card field is
 * optional, and the appview only checks CMS entries against that schema, so
 * an app needs an id (the list key) and a title. Apps without a website or a
 * profile render without buttons. Module-level so its identity is stable as a
 * `select`.
 */
function selectApps(data: AppsResponse): AtmosphereApp[] {
  return data.apps.filter(
    (app): app is AtmosphereApp => !!(app.id && app.title),
  )
}

/**
 * Fetches the full curated apps catalog, in the order the server returns it.
 * The endpoint also accepts a `category`, but we omit it and filter in memory
 * instead. Featured apps are the exception, see
 * `useAtmosphereFeaturedAppsQuery`.
 */
export function useAtmosphereAppsQuery() {
  const client = useAppviewClient()

  return useQuery({
    queryKey: createQueryKey(useAtmosphereAppsQueryRoot, {did: client.did}),
    retry: 1,
    queryFn: ({signal}) =>
      client.call(app.bsky.unspecced.getAtmosphereApps, {}, {signal}),
    select: selectApps,
  })
}

/**
 * Fetches the featured apps that the carousel can render, in the curated order
 * the server returns them. These are not a category in the catalog, so they
 * need their own request.
 */
export function useAtmosphereFeaturedAppsQuery() {
  const client = useAppviewClient()

  return useQuery({
    queryKey: createQueryKey(useAtmosphereFeaturedAppsQueryRoot, {
      did: client.did,
    }),
    retry: 1,
    queryFn: ({signal}) =>
      client.call(
        app.bsky.unspecced.getAtmosphereApps,
        {category: 'featured'},
        {signal},
      ),
    select: selectApps,
  })
}
