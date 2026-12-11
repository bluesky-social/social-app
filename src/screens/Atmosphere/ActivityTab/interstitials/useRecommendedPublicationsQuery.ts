import {mergeModUIResults} from '@bsky/sdk/moderation'
import {type QueryClient, useQuery, useQueryClient} from '@tanstack/react-query'

import {
  aggregateUserInterests,
  createBskyAppviewHeaders,
  createBskyTopicsHeader,
} from '#/lib/api/feed/utils'
import {moderateExternalView} from '#/lib/moderation/moderateExternalView'
import {useApplyProfileShadow} from '#/state/cache/profile-shadow'
import {useLanguagePrefs} from '#/state/preferences/languages'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {STALE} from '#/state/queries'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {createQueryKey} from '#/state/queries/util'
import {useAppviewClient} from '#/state/session'
import {
  findProfiles,
  mapViewProfiles,
} from '#/screens/Atmosphere/data/mapProfiles'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {isModerationHidden} from '#/components/atmosphere/moderation'
import {prefetchLatestPublicationDocuments} from '#/components/atmosphere/StandardSite/latestDocuments'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {type RecommendedItem} from '../mix'

const useRecommendedPublicationsQueryRoot = 'useRecommendedPublicationsQuery'

type Recommendations =
  app.bsky.unspecced.getAtmosphereRecommendations.$OutputBody

export type RecommendedPublication = RecommendedItem & {
  content: Extract<AtmosphereContent, {type: 'publication'}>
}

/** The publication carousel keeps Iris order and recommendation context. */
export function useRecommendedPublicationsQuery() {
  const client = useAppviewClient()
  const {contentLanguages} = useLanguagePrefs()
  const {data: preferences} = usePreferencesQuery()
  const acceptLanguage = contentLanguages.join(',')
  const userInterests = aggregateUserInterests(preferences)
  const applyProfileShadow = useApplyProfileShadow()
  const moderationOpts = useModerationOpts()
  const queryClient = useQueryClient()

  return useQuery({
    queryKey: createQueryKey(useRecommendedPublicationsQueryRoot, {
      did: client.did,
      acceptLanguage,
      userInterests,
    }),
    enabled: !!moderationOpts,
    retry: 1,
    staleTime: STALE.SECONDS.FIFTEEN,
    queryFn: ({signal}) =>
      client
        .call(
          app.bsky.unspecced.getAtmosphereRecommendations,
          {
            kind: 'publications',
            limit: 5,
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
        .then(data => {
          // Cards list their newest articles; start loading them now.
          void prefetchLatestPublicationDocuments(
            queryClient,
            data.items.flatMap(({view}) =>
              bsky.isType(app.bsky.embed.external.viewArticlePublication, view)
                ? [view]
                : [],
            ),
          )
          return data
        }),
    select: data => {
      const seen = new Set<string>()
      const items: RecommendedPublication[] = []
      if (moderationOpts) {
        for (const {view, feedContext} of data.items) {
          if (
            !bsky.isType(app.bsky.embed.external.viewArticlePublication, view)
          ) {
            continue
          }
          const content: RecommendedPublication['content'] = {
            type: 'publication',
            view: mapViewProfiles(view, applyProfileShadow),
          }
          const decision = moderateExternalView(content.view, moderationOpts)
          const moderation = mergeModUIResults(
            decision.ui('contentList'),
            decision.ui('contentView'),
            decision.ui('contentMedia'),
          )
          if (
            seen.has(view.uri) ||
            isModerationHidden(moderation) ||
            moderation.blur
          ) {
            continue
          }
          seen.add(view.uri)
          items.push({content, moderation, reqId: data.recIdStr, feedContext})
        }
      }
      return {
        items,
        recIdStr: data.recIdStr,
        feedUri: data.feedUri,
        feedDid: data.feedDid,
      }
    },
  })
}

export function* findAllProfilesInQueryData(
  queryClient: QueryClient,
  did: string,
): Generator<bsky.profile.AnyProfileView, void> {
  const queryDatas = queryClient.getQueriesData<Recommendations>({
    queryKey: [useRecommendedPublicationsQueryRoot],
  })
  for (const [, data] of queryDatas) {
    for (const {view} of data?.items ?? []) {
      yield* findProfiles(did, map => mapViewProfiles(view, map))
    }
  }
}
