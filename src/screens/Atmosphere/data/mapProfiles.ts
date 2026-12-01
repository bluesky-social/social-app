import {
  type TimelineEntry,
  type TimelinePage,
} from '#/screens/Atmosphere/activity/rows'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

/*
 * Every place a profile lives in the Atmosphere queries' cached data, as
 * mappers. The queries' `select` maps profiles through their profile shadows,
 * and their cache finders (registered in `#/state/cache/profile-shadow`) walk
 * the same places, so the two can't drift apart.
 */

type Profile = bsky.profile.AnyProfileView
type ExploreData = app.bsky.unspecced.getAtmosphereExploreTab.$OutputBody
type ExploreSection = ExploreData[
  'articles' | 'publications' | 'photos' | 'livestreams']

/** Every lexicon view `mapViewProfiles` accepts. */
type MappableView = NonNullable<
  | app.bsky.unspecced.getAtmosphereTimelineV2.ActivitySubject['view']
  | app.bsky.unspecced.getAtmosphereRecordViews.RecordView['view']
  | ExploreSection['items'][number]['view']
>

export type ProfileMapper = <P extends Profile>(profile: P) => P

const timeline = app.bsky.unspecced.getAtmosphereTimelineV2

/** A timeline page with every profile in it passed through `map`. */
export function mapTimelinePageProfiles<Page extends TimelinePage>(
  page: Page,
  map: ProfileMapper,
): Page {
  return {
    ...page,
    feed: page.feed.map(entry => mapEntryProfiles(entry, map)),
    relatedViews: page.relatedViews.map(view =>
      bsky.isType(app.bsky.actor.defs.profileViewBasic, view)
        ? map(view)
        : view,
    ),
  }
}

/** The Explore endpoint's data with every profile in its views mapped. */
export function mapExploreProfiles(
  data: ExploreData,
  map: ProfileMapper,
): ExploreData {
  function mapSection<S extends {items: {view: MappableView}[]}>(
    section: S,
  ): S {
    return {
      ...section,
      items: section.items.map(item => ({
        ...item,
        view: mapViewProfiles(item.view, map),
      })),
    }
  }
  return {
    ...data,
    articles: mapSection(data.articles),
    publications: mapSection(data.publications),
    photos: mapSection(data.photos),
    livestreams: mapSection(data.livestreams),
  }
}

/**
 * A view with its profiles mapped: owners, subscribers, and the viewer's
 * known likers and subscribers, and the same for an article's publisher.
 */
export function mapViewProfiles<V extends MappableView | undefined>(
  view: V,
  map: ProfileMapper,
): V
export function mapViewProfiles(
  view: OwnedView | undefined,
  map: ProfileMapper,
): OwnedView | undefined {
  if (!view) return view
  return mapOwnedView(view, map)
}

/** The profiles in `walk` with this DID, e.g. for a cache finder. */
export function findProfiles(
  did: string,
  walk: (map: ProfileMapper) => unknown,
): Profile[] {
  const found: Profile[] = []
  walk(profile => {
    if (profile.did === did) found.push(profile)
    return profile
  })
  return found
}

/** The parts of an external view that hold profiles. */
type OwnedView = {
  associatedProfiles?: Profile[]
  subscribers?: Profile[]
  viewer?: {knownLikers?: Profile[]; knownSubscribers?: Profile[]}
  publisher?: OwnedView
}

function mapOwnedView(view: OwnedView, map: ProfileMapper): OwnedView {
  const viewer = view.viewer
  return {
    ...view,
    ...(view.associatedProfiles && {
      associatedProfiles: view.associatedProfiles.map(map),
    }),
    ...(view.subscribers && {subscribers: view.subscribers.map(map)}),
    ...(viewer && {
      viewer: {
        ...viewer,
        ...(viewer.knownLikers && {knownLikers: viewer.knownLikers.map(map)}),
        ...(viewer.knownSubscribers && {
          knownSubscribers: viewer.knownSubscribers.map(map),
        }),
      },
    }),
    ...(view.publisher && {publisher: mapOwnedView(view.publisher, map)}),
  }
}

function mapEntryProfiles(
  entry: TimelineEntry,
  map: ProfileMapper,
): TimelineEntry {
  if (bsky.isType(timeline.activityItem, entry)) {
    return {...entry, subject: mapSubjectProfiles(entry.subject, map)}
  }
  if (bsky.isType(timeline.activityActorGroup, entry)) {
    return {
      ...entry,
      subjects: entry.subjects.map(subject => mapSubjectProfiles(subject, map)),
    }
  }
  if (bsky.isType(timeline.activitySubjectGroup, entry)) {
    return {...entry, subject: mapSubjectProfiles(entry.subject, map)}
  }
  return entry
}

function mapSubjectProfiles(
  subject: app.bsky.unspecced.getAtmosphereTimelineV2.ActivitySubject,
  map: ProfileMapper,
): app.bsky.unspecced.getAtmosphereTimelineV2.ActivitySubject {
  return {...subject, view: mapViewProfiles(subject.view, map)}
}
