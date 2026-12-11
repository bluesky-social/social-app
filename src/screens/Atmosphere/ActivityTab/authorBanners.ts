import {type Client} from '@atproto/lex'
import {type AtIdentifierString} from '@atproto/syntax'
import {type QueryClient} from '@tanstack/react-query'

import {RQKEY as profileQueryKey} from '#/state/queries/profile'
import {type TimelineEntry} from '#/screens/Atmosphere/activity/rows'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

const timeline = app.bsky.unspecced.getAtmosphereTimelineV2

/** The most actors `getProfiles` takes in one call. */
const PROFILES_PER_REQUEST = 25

type View =
  | app.bsky.unspecced.getAtmosphereTimelineV2.ActivitySubject['view']
  | app.bsky.unspecced.getAtmosphereRecommendedActivity.Item['view']

/** Every content view on a timeline page, grouped activity included. */
export function* getTimelineViews(feed: TimelineEntry[]): Generator<View> {
  for (const entry of feed) {
    if (bsky.isType(timeline.activityItem, entry)) {
      yield entry.subject.view
    } else if (bsky.isType(timeline.activityActorGroup, entry)) {
      for (const subject of entry.subjects) yield subject.view
    } else if (bsky.isType(timeline.activitySubjectGroup, entry)) {
      yield entry.subject.view
    }
  }
}

/**
 * The publications on a timeline page that show as a card of their own, so
 * list their newest articles. A group of several is a card with others
 * stacked under it, which doesn't list them.
 */
export function* getStandalonePublicationViews(
  feed: TimelineEntry[],
): Generator<app.bsky.embed.external.ViewArticlePublication> {
  for (const entry of feed) {
    const views = bsky.isType(timeline.activityItem, entry)
      ? [entry.subject.view]
      : bsky.isType(timeline.activityActorGroup, entry) &&
          entry.subjects.length === 1
        ? [entry.subjects[0].view]
        : bsky.isType(timeline.activitySubjectGroup, entry)
          ? [entry.subject.view]
          : []
    for (const view of views) {
      if (bsky.isType(app.bsky.embed.external.viewArticlePublication, view)) {
        yield view
      }
    }
  }
}

/**
 * The authors whose banners these views' article cards would borrow: articles
 * without an image of their own, by authors whose profile isn't cached yet.
 */
export function getBannerlessArticleAuthors(
  views: Iterable<View>,
  queryClient: QueryClient,
) {
  const dids = new Set<string>()
  for (const view of views) {
    if (!bsky.isType(app.bsky.embed.external.viewArticle, view)) continue
    if (view.image) continue
    const did = getAssociatedProfile(view.associatedProfiles)?.did
    if (did && !queryClient.getQueryData(profileQueryKey(did))) dids.add(did)
  }
  return [...dids]
}

/**
 * Caches the profiles of the authors whose banners article cards borrow, in a
 * few batched requests, before the cards render. Without it each card fetched
 * its author's profile on mount, and the banner then pushed the card and
 * everything below it down. If a request fails, those cards fetch their own.
 */
export async function preloadAuthorBanners({
  views,
  client,
  queryClient,
  signal,
}: {
  views: Iterable<View>
  client: Client
  queryClient: QueryClient
  signal?: AbortSignal
}) {
  const dids = getBannerlessArticleAuthors(views, queryClient)
  const batches: string[][] = []
  for (let i = 0; i < dids.length; i += PROFILES_PER_REQUEST) {
    batches.push(dids.slice(i, i + PROFILES_PER_REQUEST))
  }
  await Promise.all(
    batches.map(async actors => {
      try {
        const {profiles} = await client.call(
          app.bsky.actor.getProfiles,
          {actors: actors as AtIdentifierString[]},
          {signal},
        )
        for (const profile of profiles) {
          queryClient.setQueryData(profileQueryKey(profile.did), profile)
        }
      } catch {}
    }),
  )
}
