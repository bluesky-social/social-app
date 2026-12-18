import {useCallback, useMemo} from 'react'
import {type Client} from '@atproto/lex'
import {type AtUriString} from '@atproto/syntax'
import {type ModerationOpts, type ModerationUI} from '@bsky/sdk/moderation'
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
import {
  findProfiles,
  mapViewProfiles,
  type ProfileMapper,
} from '#/screens/Atmosphere/ActivityTab/data/mapProfiles'
import {usePageCache} from '#/screens/Atmosphere/ActivityTab/data/pageCache'
import {moderateActivity} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {toViewContent} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {isModerationHidden} from '#/components/atmosphere/moderation'
import {app} from '#/lexicons'
import type * as bsky from '#/types/bsky'

/** The most records `getAtmosphereRecordViews` takes. */
const MAX_URIS_PER_REQUEST = 25

const useActivityListQueryRoot = 'useActivityListQuery'

type ActivityListPage = {
  items: {
    uri: AtUriString
    view: app.bsky.unspecced.getAtmosphereRecordViews.RecordView['view']
  }[]
  /** Offset into `uris` of the next page. */
  cursor: number | undefined
}

/**
 * One page of views for `uris`, starting at offset `start`. Views are
 * index-aligned with the requested records.
 */
export async function fetchActivityListPage(
  client: Client,
  uris: AtUriString[],
  start: number,
): Promise<ActivityListPage> {
  const end = start + MAX_URIS_PER_REQUEST
  const page = uris.slice(start, end)
  if (page.length === 0) return {items: [], cursor: undefined}
  const {views} = await client.call(
    app.bsky.unspecced.getAtmosphereRecordViews,
    {records: page.map(uri => ({uri}))},
  )
  return {
    items: page.map((uri, i) => ({uri, view: views[i]?.view})),
    cursor: end < uris.length ? end : undefined,
  }
}

/** A card to render, or a warning when the record has no usable view. */
export type ActivityListItem =
  | {uri: AtUriString; content: AtmosphereContent; moderation: ModerationUI}
  | {uri: AtUriString; content: undefined}

/** Everything `select` reads, besides the query data. See `usePageCache`. */
type SelectArgs = {
  moderationOpts: ModerationOpts
  applyProfileShadow: ProfileMapper
}

function toItems(
  page: ActivityListPage,
  {moderationOpts, applyProfileShadow}: SelectArgs,
) {
  return page.items.flatMap(({uri, view}): ActivityListItem[] => {
    const content = toViewContent(mapViewProfiles(view, applyProfileShadow))
    if (!content) return [{uri, content}]
    // Livestreams only show in the live now row.
    if (content.type === 'livestream') return []
    const moderation = moderateActivity(content, undefined, moderationOpts)
    return isModerationHidden(moderation) ? [] : [{uri, content, moderation}]
  })
}

/**
 * Hydrates a fixed list of records, a page at a time. The cursor is just an
 * offset into `uris`, like the notifications activity list. As with the
 * timeline, profile shadows and moderation apply in `select` over the raw
 * cached views.
 */
export function useActivityListQuery(uris: AtUriString[]) {
  const client = useAppviewClient()
  const {currentAccount} = useSession()
  const viewer = currentAccount?.did
  const moderationOpts = useModerationOpts()
  const applyProfileShadow = useApplyProfileShadow()
  const cachedItems = usePageCache(toItems)

  /*
   * Memoized explicitly, despite the React Compiler: their identities decide
   * when `select` reruns and when cached pages are derived again.
   */
  const selectArgs = useMemo<SelectArgs | undefined>(
    () => moderationOpts && {moderationOpts, applyProfileShadow},
    [moderationOpts, applyProfileShadow],
  )

  return useInfiniteQuery({
    queryKey: createQueryKey(useActivityListQueryRoot, {viewer, uris}),
    // Wait for moderation opts so hidden cards never flash in.
    enabled: !!viewer && !!moderationOpts,
    queryFn: ({pageParam}) => fetchActivityListPage(client, uris, pageParam),
    initialPageParam: 0,
    getNextPageParam: page => page.cursor,
    staleTime: STALE.MINUTES.ONE,
    select: useCallback(
      (data: InfiniteData<ActivityListPage, number>) => ({
        pageParams: data.pageParams,
        pages: selectArgs
          ? data.pages.map(page => cachedItems(page, selectArgs))
          : [],
      }),
      [selectArgs, cachedItems],
    ),
  })
}

export function* findAllProfilesInQueryData(
  queryClient: QueryClient,
  did: string,
): Generator<bsky.profile.AnyProfileView, void> {
  const queryDatas = queryClient.getQueriesData<InfiniteData<ActivityListPage>>(
    {queryKey: [useActivityListQueryRoot]},
  )
  for (const [, data] of queryDatas) {
    for (const page of data?.pages ?? []) {
      for (const {view} of page.items) {
        yield* findProfiles(did, map => mapViewProfiles(view, map))
      }
    }
  }
}
