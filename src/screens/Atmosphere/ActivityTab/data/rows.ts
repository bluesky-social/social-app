import {type AtUriString} from '@atproto/syntax'
import {
  mergeModUIResults,
  moderatePost,
  moderateProfile,
  ModerationDecision,
  type ModerationOpts,
  type ModerationUI,
} from '@bsky/sdk/moderation'

import {sortGroupItems} from '#/screens/Atmosphere/ActivityTab/data/sortGroupItems'
import {
  type AtmosphereContent,
  getAssociatedProfile,
  getGalleryImage,
} from '#/components/atmosphere/content'
import {
  isActorHidden,
  isModerationHidden,
  moderateAtmosphereContent,
} from '#/components/atmosphere/moderation'
import {withPostLinkThumb} from '#/components/atmosphere/StandardSite/utils'
import {app, place, site, social} from '#/lexicons'
import * as bsky from '#/types/bsky'

const timeline = app.bsky.unspecced.getAtmosphereTimelineV2

type Profile = bsky.profile.AnyProfileView
type Profiles = ReadonlyMap<string, app.bsky.actor.defs.ProfileViewBasic>
export type TimelinePage = Pick<
  app.bsky.unspecced.getAtmosphereTimelineV2.$OutputBody,
  'feed' | 'relatedViews'
>
export type TimelineEntry = TimelinePage['feed'][number]
type Subject = app.bsky.unspecced.getAtmosphereTimelineV2.ActivitySubject
type SubjectView = Subject['view']

/** Activity collections (record NSIDs) this tab knows how to render. */
const ACTIVITY_COLLECTIONS = [
  site.standard.document.$type,
  site.standard.graph.recommend.$type,
  site.standard.graph.subscription.$type,
  social.grain.gallery.$type,
  place.stream.livestream.$type,
] as const

type ActivityCollection = (typeof ACTIVITY_COLLECTIONS)[number]

function isActivityCollection(nsid: string): nsid is ActivityCollection {
  return (ACTIVITY_COLLECTIONS as readonly string[]).includes(nsid)
}

/**
 * Activity on the card's content by people the viewer follows, named in its
 * social proof, e.g. "Recommended by Danielle +2 others".
 */
export type RelatedActivity = {
  collection: typeof site.standard.graph.recommend.$type
  /** Actors to show, with moderated ones left out. Never empty. */
  actors: app.bsky.actor.defs.ProfileViewBasic[]
  /** Every actor, including moderated ones, for "+N". */
  actorCount: number
}

export type ActivityCardRow = {
  kind: 'card'
  key: string
  collection: ActivityCollection
  /** The lead actor, shown as the avatar and first name in the sentence. */
  actor: Profile
  /**
   * Actors to show in the header, newest first and starting with `actor`. A
   * subject group lists every actor the viewer can see that the timeline
   * returned a profile for (at most three); other rows list just `actor`.
   */
  actors: Profile[]
  /** Distinct actors besides `actor`, including hidden ones ("and 2 others"). */
  otherActorCount: number
  /** Activities in this row; more than one means an actor group. */
  activityCount: number
  /**
   * The timeline entry the row came from: one activity, one actor's
   * activities (`actorGroup`), or several actors' on one record
   * (`subjectGroup`).
   */
  grouping: 'single' | 'actorGroup' | 'subjectGroup'
  /**
   * What each activity in an actor group targets (the articles, not the
   * recommends), newest first, for the linked content count.
   */
  subjectUris?: AtUriString[]
  /**
   * Every visible item in an actor group of more than one subject, starting
   * with `content`. Ordered by `sortGroupItems`, not by time. Only some
   * subjects are hydrated, so `subjectUris` can list more, and this can hold
   * just `content`. `getActivityGroupLayout` decides what shows below
   * `content`'s card. Unset for livestreams, which only show in the live now
   * row.
   */
  groupItems?: ActivityGroupItem[]
  indexedAt: string
  content: AtmosphereContent
  related: RelatedActivity[]
  /** Hidden cards are already dropped, so any blur here can be revealed. */
  moderation: ModerationUI
}

export type ActivityGroupItem = {
  /** The subject record, as in `subjectUris`. */
  uri: AtUriString
  content: AtmosphereContent
  moderation: ModerationUI
}

type ActivityWarningRow = {
  kind: 'warning'
  key: string
  reason: 'unsupported-entry' | 'unexpected-content' | 'missing-actor'
}

export type ActivityRow = ActivityCardRow | ActivityWarningRow

/**
 * The single boundary between the API response and the UI. Every entry
 * becomes at most one row. Moderation drops cards the user must not see (see
 * `isModerationHidden`); anything else we can't fully render becomes a visible
 * warning instead of being dropped.
 */
export function toActivityRows(
  {feed, relatedViews}: TimelinePage,
  /** Position of this page in the list; keeps fallback row keys unique. */
  pageIndex: number,
  moderationOpts: ModerationOpts,
): ActivityRow[] {
  const profiles = new Map<string, app.bsky.actor.defs.ProfileViewBasic>()
  for (const view of relatedViews) {
    if (bsky.isType(app.bsky.actor.defs.profileViewBasic, view)) {
      profiles.set(view.did, view)
    }
  }
  return feed.flatMap((entry, index) => {
    const row = toActivityRow(
      entry,
      `unsupported:${pageIndex}:${index}`,
      profiles,
      moderationOpts,
    )
    return row ? [row] : []
  })
}

function toActivityRow(
  entry: TimelineEntry,
  /** For entries with no identity of their own. */
  fallbackKey: string,
  profiles: Profiles,
  moderationOpts: ModerationOpts,
): ActivityRow | undefined {
  if (bsky.isType(timeline.activityItem, entry)) {
    return toCardRow(moderationOpts, {
      key: entry.ref.uri,
      collection: entry.collection,
      actor: profiles.get(entry.actor),
      otherActorCount: 0,
      activityCount: 1,
      grouping: 'single',
      indexedAt: entry.indexedAt,
      subject: entry.subject,
      related: toRelatedActivity(
        entry.relatedActivity,
        profiles,
        moderationOpts,
      ),
    })
  }
  if (bsky.isType(timeline.activityActorGroup, entry)) {
    const subjectUris = distinct(entry.activities.map(a => a.subject))
    // The newest few subjects are hydrated, each moderated on its own.
    const rows = entry.subjects.map(subject =>
      toCardRow(moderationOpts, {
        key: entry.activities[0].ref.uri,
        collection: entry.collection,
        actor: profiles.get(entry.actor),
        otherActorCount: 0,
        activityCount: entry.activities.length,
        grouping: 'actorGroup',
        subjectUris,
        indexedAt: entry.indexedAt,
        subject,
        related: [],
      }),
    )
    const cards = rows.flatMap((row, index) =>
      row?.kind === 'card'
        ? [
            {
              row,
              uri: entry.subjects[index].ref.uri,
              content: row.content,
              moderation: row.moderation,
            },
          ]
        : [],
    )
    // With no card to show, report the newest subject's warning, if any.
    if (!cards.length) return rows[0]
    if (
      subjectUris.length < 2 ||
      entry.collection === place.stream.livestream.$type
    ) {
      return cards[0].row
    }
    const sorted = sortGroupItems(cards, moderationOpts)
    return {
      ...sorted[0].row,
      groupItems: sorted.map(({uri, content, moderation}) => ({
        uri,
        content,
        moderation,
      })),
    }
  }
  if (bsky.isType(timeline.activitySubjectGroup, entry)) {
    const actorDids = distinct(entry.activities.map(a => a.actor))
    const visibleActors = actorDids.flatMap(did => {
      const actor = profiles.get(did)
      return actor && !isActorHidden(actor, moderationOpts) ? [actor] : []
    })
    /*
     * Lead with the newest actor the viewer can see, so one muted actor
     * doesn't hide the group. If none is visible, the newest one leads and
     * moderation drops the card.
     */
    const lead = visibleActors[0] ?? profiles.get(actorDids[0])
    return toCardRow(moderationOpts, {
      key: entry.activities[0].ref.uri,
      collection: entry.collection,
      actor: lead,
      actors: visibleActors.length ? visibleActors : undefined,
      otherActorCount: actorDids.length - 1,
      activityCount: 1,
      grouping: 'subjectGroup',
      indexedAt: entry.indexedAt,
      subject: entry.subject,
      related: [],
    })
  }
  return {kind: 'warning', key: fallbackKey, reason: 'unsupported-entry'}
}

function toCardRow(
  moderationOpts: ModerationOpts,
  {
    key,
    collection,
    actor,
    actors,
    subject,
    ...rest
  }: Omit<
    ActivityCardRow,
    'kind' | 'collection' | 'actor' | 'actors' | 'content' | 'moderation'
  > & {
    collection: string
    actor: Profile | undefined
    /** Defaults to just `actor`. */
    actors?: Profile[]
    subject: Subject
  },
): ActivityRow | undefined {
  if (!isActivityCollection(collection)) {
    return {kind: 'warning', key, reason: 'unsupported-entry'}
  }
  if (!actor) return {kind: 'warning', key, reason: 'missing-actor'}
  const viewContent = toContent(collection, subject.view)
  if (!viewContent) {
    return {kind: 'warning', key, reason: 'unexpected-content'}
  }
  const {content, imagePost} = withPostImage(viewContent, subject)
  const moderation = moderateActivity(content, actor, moderationOpts, imagePost)
  if (isModerationHidden(moderation)) return undefined
  return {
    kind: 'card',
    key,
    collection,
    actor,
    actors: actors ?? [actor],
    content,
    moderation,
    ...rest,
  }
}

/**
 * Articles shared via a quote link can borrow the link card image from their
 * linked Bluesky post, if that card points at this document (see
 * `withPostLinkThumb`). The post is returned so its media moderation applies
 * to the borrowed image.
 */
function withPostImage(
  content: AtmosphereContent,
  {ref, bskyPostView}: Subject,
): {content: AtmosphereContent; imagePost?: app.bsky.feed.defs.PostView} {
  if (content.type !== 'article') return {content}
  const embed = bskyPostView?.embed
  if (!bsky.isType(app.bsky.embed.external.view, embed)) return {content}
  if (!embed.external.associatedRefs?.some(({uri}) => uri === ref.uri)) {
    return {content}
  }
  const view = withPostLinkThumb(content.view, embed.external)
  if (view === content.view) return {content}
  return {content: {...content, view}, imagePost: bskyPostView}
}

/** The content each collection's activities target. */
const CONTENT_TYPES: Record<ActivityCollection, AtmosphereContent['type']> = {
  [site.standard.document.$type]: 'article',
  [site.standard.graph.recommend.$type]: 'article',
  [site.standard.graph.subscription.$type]: 'publication',
  [social.grain.gallery.$type]: 'gallery',
  [place.stream.livestream.$type]: 'livestream',
}

/** Each collection must carry exactly one kind of view. */
function toContent(
  collection: ActivityCollection,
  view: SubjectView,
): AtmosphereContent | undefined {
  const content = toViewContent(view)
  return content?.type === CONTENT_TYPES[collection] ? content : undefined
}

/**
 * The card for one record on the activity list, or undefined when its view is
 * missing or can't be rendered.
 */
export function toViewContent(
  view: SubjectView | undefined,
): AtmosphereContent | undefined {
  const external = app.bsky.embed.external
  if (bsky.isType(external.viewArticle, view)) return {type: 'article', view}
  if (bsky.isType(external.viewArticlePublication, view)) {
    return {type: 'publication', view}
  }
  if (bsky.isType(external.viewGallery, view)) {
    // The card needs a photo to show and an author for its byline.
    return getGalleryImage(view) &&
      getAssociatedProfile(view.associatedProfiles)
      ? {type: 'gallery', view}
      : undefined
  }
  if (bsky.isType(external.viewLivestream, view)) {
    return {type: 'livestream', view}
  }
  return undefined
}

/**
 * One entry per related collection. The timeline only includes profiles for
 * the newest few actors of each, so `actors` can be shorter than
 * `actorCount` even before moderation.
 */
function toRelatedActivity(
  activities: app.bsky.unspecced.getAtmosphereTimelineV2.ActivityItemRelatedActivity[] = [],
  profiles: Profiles,
  moderationOpts: ModerationOpts,
): RelatedActivity[] {
  // Recommends are the only related activity the timeline returns today.
  const actorDids = distinct(
    activities
      .filter(a => a.collection === site.standard.graph.recommend.$type)
      .map(a => a.actor),
  )
  const actors = actorDids.flatMap(did => {
    const actor = profiles.get(did)
    return actor && !isActorHidden(actor, moderationOpts) ? [actor] : []
  })
  // With nobody left to name, social proof uses the view's knownLikers.
  if (actors.length === 0) return []
  return [
    {
      collection: site.standard.graph.recommend.$type,
      actors,
      actorCount: actorDids.length,
    },
  ]
}

/** Values in first-seen order, without repeats. */
function distinct<T>(values: T[]): T[] {
  return [...new Set(values)]
}

/**
 * Moderation for one activity card: its content (and the content's owner),
 * an article's publisher, and the actor who did the activity, when known.
 */
export function moderateActivity(
  content: AtmosphereContent,
  actor: bsky.profile.AnyProfileView | undefined,
  opts: ModerationOpts,
  /** The post whose image the card borrows, if any. */
  imagePost?: app.bsky.feed.defs.PostView,
): ModerationUI {
  const decision = ModerationDecision.merge(
    moderateAtmosphereContent(content, opts),
    actor ? moderateProfile(actor, opts) : undefined,
  )
  return mergeModUIResults(
    decision.ui('contentList'),
    decision.ui('contentMedia'),
    // Only the image is borrowed, so the post's text moderation doesn't apply.
    imagePost && moderatePost(imagePost, opts).ui('contentMedia'),
  )
}
