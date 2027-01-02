import {MMKV} from 'react-native-mmkv'
import {configureCache, setPolyfills} from '@growthbook/growthbook'
import {type I18n} from '@lingui/core'
import {msg} from '@lingui/core/macro'

import {onAnyAppReturn} from '#/lib/appState'
import {timeout} from '#/lib/async/timeout'
import {Logger} from '#/logger'
import {readFeatureBootstrap} from '#/analytics/features/bootstrap'
import {createGrowthBook, refreshGrowthBook} from '#/analytics/features/client'
import {Features} from '#/analytics/features/types'
import {getNavigationMetadata, type Metadata} from '#/analytics/metadata'
import * as env from '#/env'

export {Features} from '#/analytics/features/types'

const logger = Logger.create(Logger.Context.Growthbook)
const CACHE = new MMKV({id: 'bsky_features_cache'})

const BETA_USER_ATTRIBUTE = 'isBetaUser'
const FETCHED_AT_KEY = 'bsky_fetched_at'

/**
 * When the payload `init` loads from the cache was fetched. The SDK writes the
 * cache after every successful fetch, but doesn't keep the time. Read once,
 * because later fetches only reach the cache, not `features`.
 */
const cachedAt = CACHE.getNumber(FETCHED_AT_KEY) ?? 0

setPolyfills({
  localStorage: {
    getItem: key => {
      return CACHE.getString(key) ?? null
    },
    setItem: (key, value) => {
      CACHE.set(key, value)
      CACHE.set(FETCHED_AT_KEY, Date.now())
    },
  },
})

/*
 * The SDK ignores a cached payload older than `maxAge` (default 4 h), so a
 * launch the morning after waits on the network, and renders with every gate
 * off if that's slow. An older payload is still right for nearly every gate,
 * and `init` refetches it in the background for the next launch.
 */
configureCache({maxAge: 48 * 60 * 60 * 1000})

/**
 * We vary the amount of time we wait for GrowthBook to fetch feature
 * gates based on the strategy specified.
 */
export type FeatureFetchStrategy = 'prefer-low-latency' | 'prefer-fresh-gates'

const TIMEOUT_INIT = 2000 // TODO should base on p99 or something
const TIMEOUT_PREFER_LOW_LATENCY = 250
const TIMEOUT_PREFER_FRESH_GATES = 1500

/**
 * A cached payload younger than this gates a session resume without waiting
 * on the network.
 */
const FRESH_CACHE_MAX_AGE = 4 * 60 * 60 * 1000

/**
 * Matches the OTA update check in `useOTAUpdates`.
 */
const REFRESH_MIN_TIME_AWAY = 15 * 60 * 1000

const sdkOptions = {
  apiHost: env.GROWTHBOOK_API_HOST,
  clientKey: env.GROWTHBOOK_CLIENT_KEY,
  enableDevMode: env.IS_INTERNAL,
}
const bootstrap = readFeatureBootstrap(sdkOptions)

/**
 * Shared SDK instance. Assumes a single active account context, with attributes
 * supplied by AnalyticsFeaturesContext before its children evaluate features.
 */
export const features = createGrowthBook(sdkOptions, bootstrap)

/**
 * Initializer promise that must be awaited before using the GrowthBook
 * instance or rendering the `AnalyticsFeaturesContext`. A valid HTML bootstrap
 * is available synchronously while this revalidates it. Without one, a slow
 * initialization may cause a flash of uncustomized content.
 */
export const init = bootstrap
  ? refreshGrowthBook(features, {timeout: TIMEOUT_INIT})
  : features.init({timeout: TIMEOUT_INIT}).then(res => {
      if (!res.success) {
        logger.warn('GrowthBook initialization failed or timed out', {
          source: res.source,
          safeMessage: res.error?.toString(),
        })
      }
    })

/*
 * `features` only takes new rules when we ask for them, so an app kept in
 * memory would otherwise keep the rules from its last cold start. Gates are
 * read when they're evaluated, so this changes whatever evaluates next without
 * re-rendering anything.
 */
onAnyAppReturn(({timeAway}) => {
  if (timeAway < REFRESH_MIN_TIME_AWAY) return
  const refreshed = bootstrap
    ? refreshGrowthBook(features)
    : features.refreshFeatures()
  refreshed.catch((e: unknown) => {
    logger.warn('GrowthBook refresh on return failed', {safeMessage: e})
  })
})

/**
 * Refresh feature gates from GrowthBook.
 */
export async function refresh({strategy}: {strategy: FeatureFetchStrategy}) {
  if (strategy === 'prefer-low-latency') {
    // The HTML bootstrap is as fresh as the page
    if (bootstrap) return
    /*
     * Rules are evaluated on the device, so the payload is the same for every
     * account. A recent one gates the first render as well as a fresh one, so
     * use what `init` loaded from the cache, which refetches it in the
     * background for the next launch. An older one is worth a short wait on
     * that refetch, falling back to the cached payload if it's slow.
     */
    if (Date.now() - cachedAt < FRESH_CACHE_MAX_AGE) {
      await Promise.race([init, timeout(TIMEOUT_PREFER_LOW_LATENCY)])
    } else {
      await features.refreshFeatures({timeout: TIMEOUT_PREFER_LOW_LATENCY})
    }
    return
  }
  const options = {timeout: TIMEOUT_PREFER_FRESH_GATES}
  await (bootstrap
    ? refreshGrowthBook(features, options)
    : features.refreshFeatures(options))
}

export function getFeatures() {
  return features.getFeatures()
}

export function getFeatureDescription(feature: Features, i18n: I18n) {
  switch (feature) {
    case Features.AtmosphereScreenEnable:
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Atmosphere Screen',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message: 'Explore apps and activity from across the Atmosphere.',
            comment: 'Description of a feature flag (Atmosphere Screen)',
          }),
        ),
      }
    case Features.PostFeedKnownLikersEnable:
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Social proofing on posts',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message: 'Spot posts your friends and follows have liked.',
            comment: 'Description of a feature flag (Social proofing on posts)',
          }),
        ),
      }
    case Features.FollowingV2Enable:
      // Following v2 behaviour is native-only, see `isFollowingV2Eligible`
      if (env.IS_WEB) return null
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Keep your place in the Following feed',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'Save your position in the Following feed between sessions. New posts wait above you until you’re ready to view them.',
            comment:
              'Description of a feature flag (Keep your place in the Following feed)',
          }),
        ),
      }
    case Features.PostViewCountsEnable:
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Post view counts',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'See how often your posts were seen. No one else can see this number and it can be disabled from your content and media settings.',
            comment: 'Description of a feature flag (Post view counts)',
          }),
        ),
      }
    case Features.WebListVirtualizationEnable:
      // Only the web List is affected; native lists are already virtualized
      if (!env.IS_WEB) return null
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Feed rendering improvements',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'Feeds and lists keep only nearby posts in the page, so performance stays steady however far you scroll.',
            comment:
              'Description of a feature flag (Feed rendering improvements)',
          }),
        ),
      }
    case Features.NativeMenusEnable:
      // Web always renders `InlineMenu` as a dropdown
      if (env.IS_WEB) return null
      return {
        key: feature,
        name: i18n._(
          msg({
            message: 'Native menus',
            comment: 'Name for a feature flag',
          }),
        ),
        description: i18n._(
          msg({
            message:
              'Some menus open as your phone’s own menus, right next to the button you tapped, instead of sliding up from the bottom of the screen.',
            comment: 'Description of a feature flag (Native menus)',
          }),
        ),
      }
    default:
      return null
  }
}

/**
 * Walks a GrowthBook condition tree to determine whether it targets the given
 * attribute. Conditions can nest via the logical operators `$and`, `$or`,
 * `$nor` (arrays of sub-conditions) and `$not` (a single sub-condition), so a
 * flat scan of the top-level keys would miss e.g.
 * `{$and: [{isBetaUser: true}, ...]}`. Dot-notation access (e.g.
 * `isBetaUser.foo`) counts as targeting the attribute as well.
 */
function conditionTargetsAttribute(
  condition: unknown,
  attribute: string,
): boolean {
  if (!condition || typeof condition !== 'object') return false

  for (const [key, value] of Object.entries(condition)) {
    if (key === attribute || key.startsWith(`${attribute}.`)) return true

    if (key === '$and' || key === '$or' || key === '$nor') {
      if (
        Array.isArray(value) &&
        value.some(sub => conditionTargetsAttribute(sub, attribute))
      ) {
        return true
      }
    } else if (key === '$not') {
      if (conditionTargetsAttribute(value, attribute)) return true
    }
  }

  return false
}

export function getTargetedFeatures(i18n: I18n) {
  const allFeatures = features.getFeatures()
  const targetedFeatures: {key: Features; name: string; description: string}[] =
    []
  for (const [featureKey, feature] of Object.entries(allFeatures)) {
    // Check if the feature contains any rules
    if (!feature.rules) continue

    // Determine if any rule targets the beta user attribute
    const hasTargeting = feature.rules.some(rule =>
      conditionTargetsAttribute(rule.condition, BETA_USER_ATTRIBUTE),
    )

    if (hasTargeting) {
      const featureName = getFeatureDescription(featureKey as Features, i18n)
      if (featureName) {
        targetedFeatures.push(featureName)
      }
    }
  }

  return targetedFeatures
}

/**
 * Whether `feature` is on for the current user because they opted in to beta
 * features, i.e. the rule GrowthBook matched for them targets the beta user
 * attribute, as the features listed on the Beta features screen do.
 */
export function isOnForBetaUser(feature: Features): boolean {
  const result = features.evalFeature(feature)
  if (!result.on || !result.ruleId) return false
  const rules = features.getFeatures()[feature]?.rules
  const rule = rules?.find(({id}) => id === result.ruleId)
  return conditionTargetsAttribute(rule?.condition, BETA_USER_ATTRIBUTE)
}

/**
 * Converts our metadata into GrowthBook attributes and sets them. GrowthBook
 * attributes are manually configured in the GrowthBook dashboard. So these
 * values need to match exactly. Therefore, let's add them here manually to and
 * not spread them to avoid mistakes.
 *
 * Analytics session IDs are event metadata only, not feature targeting or
 * experiment bucketing inputs. They are intentionally excluded from GrowthBook
 * attributes, so session rotation does not require feature reevaluation.
 */
export function setAttributes({
  base,
  geolocation,
  session,
  preferences,
}: Metadata) {
  void features.setAttributes({
    deviceId: base.deviceId,
    platform: base.platform,
    appVersion: base.appVersion,
    countryCode: geolocation.countryCode,
    regionCode: geolocation.regionCode,
    did: session?.did,
    isBskyPds: session?.isBskyPds,
    appLanguage: preferences?.appLanguage,
    contentLanguages: preferences?.contentLanguages,
    currentScreen: getNavigationMetadata()?.currentScreen,
    isBetaUser: base.isBetaUser,
  })
}
