import {type UriString} from '@atproto/lex'
import {useQuery} from '@tanstack/react-query'
import shuffle from 'lodash.shuffle'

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

/** An app with the banner the featured card is built around. */
export type FeaturedApp = AtmosphereApp & {banner: UriString}

/**
 * The apps cards can render, in server order: they need an id, a title, and
 * a website or a profile to link to. Keeps the first app for each id.
 */
function getValidApps(data: AppsResponse): AtmosphereApp[] {
  const seen = new Set<string>()
  return data.apps.filter((app): app is AtmosphereApp => {
    if (!app.id || !app.title || !(app.url || app.profile)) return false
    if (seen.has(app.id)) return false
    seen.add(app.id)
    return true
  })
}

/*
 * The selects are module-level so their identity is stable: they rerun only
 * when the fetched data changes, not on every render, and the cache keeps the
 * raw response.
 */

function selectApps(data: AppsResponse): AtmosphereApp[] {
  return shuffle(getValidApps(data))
}

function selectFeaturedApps(data: AppsResponse): FeaturedApp[] {
  return getValidApps(data).filter((app): app is FeaturedApp => !!app.banner)
}

/**
 * Fetches the full curated apps catalog, in a random order per observer. The
 * endpoint also accepts a `category`, but we omit it and filter in memory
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
    select: selectFeaturedApps,
  })
}
