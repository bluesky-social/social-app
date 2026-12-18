import {type AtmosphereApp} from '#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery'

export function getKnownFollowerCount(app: AtmosphereApp) {
  return app.profile?.viewer?.knownFollowers?.count ?? 0
}

/**
 * A copy of the apps, sorted by how many of the viewer's follows follow them,
 * most first. Ties keep their order.
 */
export function sortByKnownFollowers(apps: AtmosphereApp[]) {
  return [...apps].sort(
    (x, y) => getKnownFollowerCount(y) - getKnownFollowerCount(x),
  )
}
