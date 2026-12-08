import {useCallback, useMemo} from 'react'
import {type ModerationOpts} from '@bsky/sdk/moderation'
import {
  type InfiniteData,
  type QueryClient,
  useInfiniteQuery,
} from '@tanstack/react-query'

import {useApplyProfileShadow} from '#/state/cache/profile-shadow'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient, useSession} from '#/state/session'
import {isLive} from '#/screens/Atmosphere/activity/components/LivestreamCard'
import {
  type ActivityRow,
  toActivityRows,
} from '#/screens/Atmosphere/activity/rows'
import {
  findProfiles,
  mapTimelinePageProfiles,
  type ProfileMapper,
} from '#/screens/Atmosphere/data/mapProfiles'
import {usePageCache} from '#/screens/Atmosphere/data/pageCache'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {app} from '#/lexicons'
import type * as bsky from '#/types/bsky'

const useFollowingFeedQueryRoot = 'useFollowingFeedQuery'

export type Livestream = Extract<AtmosphereContent, {type: 'livestream'}>

type FollowingFeedPage = app.bsky.unspecced.getAtmosphereTimelineV2.$OutputBody

/** Everything `select` reads, besides the query data. See `usePageCache`. */
type SelectArgs = {
  moderationOpts: ModerationOpts
  applyProfileShadow: ProfileMapper
}

/**
 * The viewer's Atmosphere timeline: activity from people they follow, in time
 * order. The cache holds raw responses, and profile shadows and moderation
 * apply in `select`. Livestreams are pulled out of the pages into
 * `livestreams`, for the Live now row.
 */
export function useFollowingFeedQuery() {
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  const viewer = currentAccount?.did
  const moderationOpts = useModerationOpts()
  const applyProfileShadow = useApplyProfileShadow()
  const cachedActivityRows = usePageCache(toPageActivityRows)
  const cachedLivestreams = usePageCache(getLivestreams)

  /*
   * Memoized explicitly, despite the React Compiler: their identities decide
   * when `select` reruns and when cached pages are derived again.
   */
  const selectArgs = useMemo<SelectArgs | undefined>(
    () => moderationOpts && {moderationOpts, applyProfileShadow},
    [moderationOpts, applyProfileShadow],
  )

  return useInfiniteQuery({
    queryKey: createQueryKey(useFollowingFeedQueryRoot, {viewer}),
    // Wait for moderation opts so hidden cards never flash in.
    enabled: !!viewer && !!moderationOpts,
    queryFn: ({pageParam, signal}): Promise<FollowingFeedPage> =>
      client.call(
        app.bsky.unspecced.getAtmosphereTimelineV2,
        {cursor: pageParam},
        {signal},
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: page => page.cursor,
    staleTime: STALE.SECONDS.FIFTEEN,
    select: useCallback(
      (data: InfiniteData<FollowingFeedPage, string | undefined>) => {
        if (!selectArgs) {
          return {
            pages: [] as ActivityRow[][],
            pageParams: [] as (string | undefined)[],
            livestreams: [] as Livestream[],
          }
        }
        const activityPages = data.pages.map((page, pageIndex) =>
          cachedActivityRows(page, selectArgs, pageIndex),
        )
        const firstPage = activityPages[0]
        const livestreams = firstPage
          ? cachedLivestreams(firstPage, selectArgs)
          : []
        return {
          pages: activityPages.map(rows =>
            rows.filter(
              row => row.kind !== 'card' || row.content.type !== 'livestream',
            ),
          ),
          pageParams: data.pageParams,
          /** Live now, from the first page, in timeline order. */
          livestreams,
        }
      },
      [selectArgs, cachedActivityRows, cachedLivestreams],
    ),
  })
}

function toPageActivityRows(
  page: FollowingFeedPage,
  {moderationOpts, applyProfileShadow}: SelectArgs,
  pageIndex: number,
) {
  return toActivityRows(
    mapTimelinePageProfiles(page, applyProfileShadow),
    pageIndex,
    moderationOpts,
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
  const queryDatas = queryClient.getQueriesData<
    InfiniteData<FollowingFeedPage>
  >({queryKey: [useFollowingFeedQueryRoot]})
  for (const [, data] of queryDatas) {
    for (const page of data?.pages ?? []) {
      yield* findProfiles(did, map => mapTimelinePageProfiles(page, map))
    }
  }
}
