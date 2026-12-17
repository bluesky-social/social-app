import {useCallback, useMemo} from 'react'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
  useQueryClient,
} from '@tanstack/react-query'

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
import {isLive} from '#/screens/Atmosphere/activity/components/LivestreamCard'
import {moderateActivity} from '#/screens/Atmosphere/activity/moderation'
import {
  type ActivityRow,
  toActivityRows,
  toViewContent,
} from '#/screens/Atmosphere/activity/rows'
import {
  findProfiles,
  mapTimelinePageProfiles,
  mapViewProfiles,
  type ProfileMapper,
} from '#/screens/Atmosphere/data/mapProfiles'
import {usePageCache} from '#/screens/Atmosphere/data/pageCache'
import {
  type AtmosphereContent,
  getAssociatedProfile,
} from '#/components/atmosphere/content'
import {isModerationHidden} from '#/components/atmosphere/moderation'
import {prefetchLatestPublicationDocuments} from '#/components/atmosphere/StandardSite/latestDocuments'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {
  getStandalonePublicationViews,
  getTimelineViews,
  preloadAuthorBanners,
} from './authorBanners'
import {
  type ActivityFeedInterstitial,
  mixActivityFeed,
  type RecommendedItem,
  seededRandom,
} from './mix'

const useActivityFeedQueryRoot = 'useActivityFeedQuery'

const INTERSTITIALS: ActivityFeedInterstitial[] = [
  {key: 'featuredApps', type: 'featuredApps'},
  {key: 'recommendedPublications', type: 'recommendedPublications'},
]

export type Livestream = Extract<AtmosphereContent, {type: 'livestream'}>

/** How many recommendations to fetch; the endpoint has no further pages. */
const RECOMMENDATION_LIMIT = 50
/**
 * The longest the first page waits for its publications' newest articles, in
 * milliseconds. Past it the page shows and the lists fill in.
 */
const FIRST_PAGE_ARTICLES_WAIT = 500

type Recommendations =
  app.bsky.unspecced.getAtmosphereRecommendedActivity.$OutputBody

type ActivityFeedPage = {
  timeline: app.bsky.unspecced.getAtmosphereTimelineV2.$OutputBody
  /**
   * Only on the first page. Unset if the request failed, so activity still
   * loads.
   */
  recommendations?: Recommendations
}

/** Everything `select` reads, besides the query data. See `usePageCache`. */
type SelectArgs = {
  moderationOpts: ModerationOpts
  applyProfileShadow: ProfileMapper
}

/**
 * The Activity timeline with recommended activity mixed in, then the rest of
 * the recommendations once activity runs out (see `mixActivityFeed`). The
 * cache holds raw responses, and profile shadows, moderation and mixing apply
 * in `select`.
 */
export function useActivityFeedQuery() {
  const client = useAppviewClient()
  const queryClient = useQueryClient()
  const {currentAccount} = useSession()
  const viewer = currentAccount?.did
  const {contentLanguages} = useLanguagePrefs()
  const {data: preferences} = usePreferencesQuery()
  const acceptLanguage = contentLanguages.join(',')
  const userInterests = aggregateUserInterests(preferences)
  const moderationOpts = useModerationOpts()
  const applyProfileShadow = useApplyProfileShadow()
  const cachedActivityRows = usePageCache(toPageActivityRows)
  const cachedRecommendedItems = usePageCache(toRecommendedItems)
  const cachedLivestreams = usePageCache(getLivestreams)

  /*
   * Memoized explicitly, despite the React Compiler: their identities decide
   * when `select` reruns and when cached pages are derived again.
   */
  const selectArgs = useMemo<SelectArgs | undefined>(
    () => moderationOpts && {moderationOpts, applyProfileShadow},
    [moderationOpts, applyProfileShadow],
  )

  const fetchRecommendations = (signal: AbortSignal) =>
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
    )

  return useInfiniteQuery({
    queryKey: createQueryKey(useActivityFeedQueryRoot, {
      viewer,
      acceptLanguage,
      userInterests,
    }),
    // Wait for moderation opts so hidden cards never flash in.
    enabled: !!viewer && !!moderationOpts,
    queryFn: async ({pageParam, signal}): Promise<ActivityFeedPage> => {
      const timelineRequest = client.call(
        app.bsky.unspecced.getAtmosphereTimelineV2,
        {cursor: pageParam},
        {signal},
      )
      /*
       * Article cards without an image borrow their author's banner, so those
       * profiles load with the page and the cards render at their final size.
       */
      /*
       * Publication cards list their newest articles, read from each
       * author's PDS. The first page waits a moment for them, so the cards
       * on screen render with the list; later pages load off screen.
       */
      const preloadArticles = (page: ActivityFeedPage, wait: number) => {
        const recommended = (page.recommendations?.items ?? []).flatMap(
          ({view}) =>
            bsky.isType(app.bsky.embed.external.viewArticlePublication, view)
              ? [view]
              : [],
        )
        const loading = prefetchLatestPublicationDocuments(queryClient, [
          ...getStandalonePublicationViews(page.timeline.feed),
          ...recommended,
        ])
        return Promise.race([
          loading,
          new Promise(resolve => setTimeout(resolve, wait)),
        ])
      }
      const preload = (page: ActivityFeedPage) =>
        Promise.all([
          preloadAuthorBanners({
            views: [
              ...getTimelineViews(page.timeline.feed),
              ...(page.recommendations?.items.map(item => item.view) ?? []),
            ],
            client,
            queryClient,
            signal,
          }),
          preloadArticles(page, pageParam ? 0 : FIRST_PAGE_ARTICLES_WAIT),
        ]).then(() => page)
      if (pageParam) return preload({timeline: await timelineRequest})
      const [timeline, recommendations] = await Promise.all([
        timelineRequest,
        fetchRecommendations(signal).catch(() => undefined),
      ])
      return preload({timeline, recommendations})
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.timeline.cursor,
    staleTime: STALE.SECONDS.FIFTEEN,
    select: useCallback(
      (data: InfiniteData<ActivityFeedPage, string | undefined>) => {
        if (!selectArgs) {
          return {
            pages: [],
            pageParams: [],
            recommendations: undefined,
            livestreams: [],
          }
        }
        const recommendations = data.pages[0]?.recommendations
        const recommendedItems = recommendations
          ? cachedRecommendedItems(recommendations, selectArgs)
          : []
        const activityPages = data.pages.map((page, pageIndex) =>
          cachedActivityRows(page, selectArgs, pageIndex),
        )
        const firstPage = activityPages[0]
        const livestreams = firstPage
          ? cachedLivestreams(firstPage, selectArgs)
          : []
        const mixed = mixActivityFeed({
          interstitials: INTERSTITIALS,
          activityPages: activityPages.map(rows =>
            rows.filter(
              row => row.kind !== 'card' || row.content.type !== 'livestream',
            ),
          ),
          recommendations: recommendedItems,
          isLastPage: !data.pages.at(-1)?.timeline.cursor,
          // New spacing per recommendation batch, stable within it.
          random: seededRandom(recommendations?.recIdStr ?? ''),
        })
        return {
          pages: mixed.pages,
          pageParams: data.pageParams,
          /** The recommendations shown, with their batch feedback destination. */
          recommendations: recommendations && {
            items: mixed.recommendedItems,
            recIdStr: recommendations.recIdStr,
            feedUri: recommendations.feedUri,
            feedDid: recommendations.feedDid,
          },
          /** Live now, from the first page, in timeline order. */
          livestreams,
        }
      },
      [
        selectArgs,
        cachedActivityRows,
        cachedRecommendedItems,
        cachedLivestreams,
      ],
    ),
  })
}

function toPageActivityRows(
  page: ActivityFeedPage,
  {moderationOpts, applyProfileShadow}: SelectArgs,
  pageIndex: number,
) {
  return toActivityRows(
    mapTimelinePageProfiles(page.timeline, applyProfileShadow),
    pageIndex,
    moderationOpts,
  )
}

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

/**
 * Livestreams show in a row above the feed instead of in it, and only live
 * ones from the first page, so the row doesn't change as the feed scrolls.
 *
 * `isLive` depends on the current time, but this is cached with the first
 * page's rows, so a stream that ends stays in the row until the first page is
 * fetched again.
 */
function getLivestreams(rows: ActivityRow[]) {
  const livestreams: Livestream[] = []
  for (const row of rows) {
    if (
      row.kind === 'card' &&
      row.content.type === 'livestream' &&
      !row.moderation.blur &&
      isLive(row.content.view) &&
      !livestreams.some(({view}) => view.uri === row.content.view.uri)
    ) {
      livestreams.push(row.content)
    }
  }
  return livestreams
}

export function* findAllProfilesInQueryData(
  queryClient: QueryClient,
  did: string,
): Generator<bsky.profile.AnyProfileView, void> {
  const queryDatas = queryClient.getQueriesData<InfiniteData<ActivityFeedPage>>(
    {queryKey: [useActivityFeedQueryRoot]},
  )
  for (const [, data] of queryDatas) {
    for (const page of data?.pages ?? []) {
      yield* findProfiles(did, map =>
        mapTimelinePageProfiles(page.timeline, map),
      )
      for (const {view} of page.recommendations?.items ?? []) {
        yield* findProfiles(did, map => mapViewProfiles(view, map))
      }
    }
  }
}
