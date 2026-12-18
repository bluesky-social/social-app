import {type AtmosphereApp} from '#/screens/Atmosphere/AppsTab/useAtmosphereAppsQuery'

/** The fewest featured apps a carousel shows; fewer hides it. */
const FEATURED_HALF_MIN = 3
const FEATURED_HALF_MAX = 5

/**
 * The activity feed and the apps tab split the featured apps so they don't
 * repeat each other. The feed gets the first half, including the middle app of
 * an odd count, and the apps tab the rest. Each shows at most five, and none if
 * its half has fewer than three.
 */
export function getFeaturedAppsHalf(
  apps: AtmosphereApp[],
  half: 'first' | 'second',
) {
  const middle = Math.ceil(apps.length / 2)
  const share = half === 'first' ? apps.slice(0, middle) : apps.slice(middle)
  return share.length < FEATURED_HALF_MIN
    ? []
    : share.slice(0, FEATURED_HALF_MAX)
}
