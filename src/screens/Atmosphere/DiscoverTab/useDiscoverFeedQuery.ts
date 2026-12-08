import {useCallback, useMemo} from 'react'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {type QueryClient, useQuery} from '@tanstack/react-query'

import {
  aggregateUserInterests,
  createBskyAppviewHeaders,
  createBskyTopicsHeader,
} from '#/lib/api/feed/utils'
import {useApplyProfileShadow} from '#/state/cache/profile-shadow'
import {useLanguagePrefs} from '#/state/preferences/languages'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {STALE} from '#/state/queries'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient, useSession} from '#/state/session'
import {moderateActivity} from '#/screens/Atmosphere/activity/moderation'
import {toViewContent} from '#/screens/Atmosphere/activity/rows'
import {
  findProfiles,
  mapViewProfiles,
  type ProfileMapper,
} from '#/screens/Atmosphere/data/mapProfiles'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {isModerationHidden} from '#/components/atmosphere/moderation'
import {app} from '#/lexicons'
import type * as bsky from '#/types/bsky'
import {
  type DiscoverFeedInterstitial,
  mixDiscoverFeed,
  type RecommendedItem,
} from './mix'

const useDiscoverFeedQueryRoot = 'useDiscoverFeedQuery'

const INTERSTITIALS: DiscoverFeedInterstitial[] = [
  {key: 'featuredApps', type: 'featuredApps'},
  {key: 'recommendedPublications', type: 'recommendedPublications'},
]

/** How many recommendations to fetch; the endpoint has no further pages. */
const RECOMMENDATION_LIMIT = 50

type Recommendations =
  app.bsky.unspecced.getAtmosphereRecommendedActivity.$OutputBody

/** Everything `select` reads, besides the query data. */
type SelectArgs = {
  moderationOpts: ModerationOpts
  applyProfileShadow: ProfileMapper
}

/**
 * Recommended activity from across the Atmosphere, as the Discover feed's
 * rows with interstitials between them (see `mixDiscoverFeed`). The endpoint
 * has no cursor, so this is one request. The cache holds the raw response, and
 * profile shadows, moderation and mixing apply in `select`.
 */
export function useDiscoverFeedQuery() {
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  const viewer = currentAccount?.did
  const {contentLanguages} = useLanguagePrefs()
  const {data: preferences} = usePreferencesQuery()
  const acceptLanguage = contentLanguages.join(',')
  const userInterests = aggregateUserInterests(preferences)
  const moderationOpts = useModerationOpts()
  const applyProfileShadow = useApplyProfileShadow()

  /*
   * Memoized explicitly, despite the React Compiler: its identity decides
   * when `select` reruns.
   */
  const selectArgs = useMemo<SelectArgs | undefined>(
    () => moderationOpts && {moderationOpts, applyProfileShadow},
    [moderationOpts, applyProfileShadow],
  )

  return useQuery({
    queryKey: createQueryKey(useDiscoverFeedQueryRoot, {
      viewer,
      acceptLanguage,
      userInterests,
    }),
    // Wait for moderation opts so hidden cards never flash in.
    enabled: !!viewer && !!moderationOpts,
    queryFn: ({signal}): Promise<Recommendations> =>
      client.call(
        app.bsky.unspecced.getAtmosphereRecommendedActivity,
        {
          limit: RECOMMENDATION_LIMIT,
          ...(contentLanguages.length ? {langs: contentLanguages} : {}),
        },
        {
          signal,
          headers: {
            ...createBskyAppviewHeaders(),
            ...createBskyTopicsHeader(userInterests),
            'Accept-Language': acceptLanguage,
          },
        },
      ),
    staleTime: STALE.SECONDS.FIFTEEN,
    select: useCallback(
      (data: Recommendations) => {
        const items = selectArgs ? toRecommendedItems(data, selectArgs) : []
        return {
          rows: mixDiscoverFeed({
            recommendations: items,
            interstitials: INTERSTITIALS,
          }),
          /** The recommendations shown, with their batch feedback destination. */
          recommendations: {
            items,
            recIdStr: data.recIdStr,
            feedUri: data.feedUri,
            feedDid: data.feedDid,
          },
        }
      },
      [selectArgs],
    ),
  })
}

/**
 * The response's items as recommendations, without moderation-hidden ones or
 * repeats of the same content.
 */
function toRecommendedItems(
  recommendations: Recommendations,
  {moderationOpts, applyProfileShadow}: SelectArgs,
) {
  const seen = new Set<string>()
  return recommendations.items.flatMap(
    ({view, feedContext}): RecommendedItem[] => {
      const content = toViewContent(mapViewProfiles(view, applyProfileShadow))
      if (!content || seen.has(content.view.uri)) return []
      const moderation = moderateActivity(
        content,
        getAssociatedProfile(content.view.associatedProfiles),
        moderationOpts,
      )
      if (isModerationHidden(moderation)) return []
      // Hydrated URLs can repeat even for different source records.
      seen.add(content.view.uri)
      return [
        {
          content,
          moderation,
          reqId: recommendations.recIdStr ?? '',
          feedContext,
        },
      ]
    },
  )
}

export function* findAllProfilesInQueryData(
  queryClient: QueryClient,
  did: string,
): Generator<bsky.profile.AnyProfileView, void> {
  const queryDatas = queryClient.getQueriesData<Recommendations>({
    queryKey: [useDiscoverFeedQueryRoot],
  })
  for (const [, data] of queryDatas) {
    for (const {view} of data?.items ?? []) {
      yield* findProfiles(did, map => mapViewProfiles(view, map))
    }
  }
}
