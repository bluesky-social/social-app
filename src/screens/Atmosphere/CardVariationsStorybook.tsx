import {useEffect, useRef, useState} from 'react'
import {View} from 'react-native'
import {moderatePost} from '@bsky/sdk/moderation'
import {useQueryClient} from '@tanstack/react-query'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useSetThemePrefs} from '#/state/shell'
import {PostFeedItem} from '#/view/com/posts/PostFeedItem'
import {
  ActivityContentCard,
  ActivityRow,
} from '#/screens/Atmosphere/activity/components/ActivityRow'
import {
  isLive,
  LivestreamCard,
} from '#/screens/Atmosphere/activity/components/LivestreamCard'
import {type ActivityCardRow} from '#/screens/Atmosphere/activity/rows'
import {useRecommendedPublicationsQuery} from '#/screens/Atmosphere/ActivityTab/interstitials/useRecommendedPublicationsQuery'
import {LiveNowRow} from '#/screens/Atmosphere/ActivityTab/LiveNowRow'
import {type ActivityFeedRow} from '#/screens/Atmosphere/ActivityTab/mix'
import {RecommendedEyebrow} from '#/screens/Atmosphere/ActivityTab/RecommendedEyebrow'
import {
  type Livestream,
  useActivityFeedQuery,
} from '#/screens/Atmosphere/ActivityTab/useActivityFeedQuery'
import {AppCard} from '#/screens/Atmosphere/components/AppCard'
import {AppCardCompact} from '#/screens/Atmosphere/components/AppCard/AppCardCompact'
import {useAtmosphereAppsQuery} from '#/screens/Atmosphere/data/useAtmosphereAppsQuery'
import {useAtmosphereExploreQuery} from '#/screens/Atmosphere/data/useAtmosphereExploreQuery'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {atoms as a, useTheme} from '#/alf'
import {
  type AtmosphereContent,
  getGalleryImages,
} from '#/components/atmosphere/content'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {PublicationCard} from '#/components/atmosphere/StandardSite/PublicationCard'
import {
  getLegiblePublicationTheme,
  getPublicationTheme,
} from '#/components/atmosphere/StandardSite/utils'
import {Button, ButtonText} from '#/components/Button'
import {shouldShowKnownFollowers} from '#/components/KnownFollowers'
import {getAtmosphereEmbedContent} from '#/components/Post/Embed/AtmosphereEmbed'
import {H2, Text} from '#/components/Typography'
import {app, place, site, social} from '#/lexicons'
import * as bsky from '#/types/bsky'

/*
 * Every card shape the Atmosphere screen and post embeds render, built from
 * the signed-in account's live Atmosphere data. Cards are grouped by the
 * properties that change how they look, one real example per group, with a
 * count. Groups the live data doesn't cover are made by changing one
 * property of a real card, and marked as such.
 *
 * `globalThis.__atmosphereCardVariations` lets a debugger list the groups,
 * show one at a time, and switch themes, for taking screenshots.
 */

type Article = app.bsky.embed.external.ViewArticle
type Publication = app.bsky.embed.external.ViewArticlePublication
type Gallery = app.bsky.embed.external.ViewGallery
type LivestreamView = app.bsky.embed.external.ViewLivestream
type FeaturedApp = app.bsky.unspecced.getAtmosphereExploreTab.AppCard
type ListedApp = app.bsky.unspecced.getAtmosphereApps.AppCard
type PostView = app.bsky.feed.defs.PostView

type Section =
  | 'article'
  | 'publication'
  | 'gallery'
  | 'livestream'
  | 'liveNow'
  | 'activityRow'
  | 'recommended'
  | 'featuredApp'
  | 'listedApp'
  | 'recommendedPublication'
  | 'post'

const SECTIONS: {id: Section; title: string}[] = [
  {id: 'article', title: 'Article cards'},
  {id: 'publication', title: 'Publication cards'},
  {id: 'gallery', title: 'Photo cards'},
  {id: 'livestream', title: 'Livestream cards'},
  {id: 'liveNow', title: 'Live now row'},
  {id: 'activityRow', title: 'Activity rows'},
  {id: 'recommended', title: 'Recommended for you'},
  {id: 'featuredApp', title: 'Featured app cards'},
  {id: 'listedApp', title: 'App listing'},
  {id: 'recommendedPublication', title: 'Recommended publications'},
  {id: 'post', title: 'Inside a post'},
]

/** Fixed-width cards sit in carousels; the rest span the screen. */
const CAROUSEL_CARD_WIDTH = 320

type Variant = {
  key: string
  section: Section
  /** Properties that change the card's layout or colors. */
  tags: string[]
  /** How many cards in the live data share these tags. 0 if made up. */
  count: number
  /** Minor properties seen in this group, and on how many of its cards. */
  details: Record<string, number>
  /** What changed from a real card, for made-up variants. */
  changed?: string
  render: () => React.ReactNode
}

type Candidate = Omit<Variant, 'key' | 'count' | 'details'> & {
  details?: string[]
}

/** Layout tags, then minor details, for one card. */
type Tags = [tags: string[], details: string[]]

function colorTag(publication: Publication | undefined) {
  if (!publication) return 'no publication'
  if (!getPublicationTheme(publication)) return 'no publication colors'
  return getLegiblePublicationTheme(publication)
    ? 'publication colors'
    : 'publication colors below 4.5:1'
}

function articleTags(view: Article, hasRecommenders = false): Tags {
  const tags = view.image
    ? ['image', view.publisher ? 'publication bar' : 'no publication']
    : ['generated header', colorTag(view.publisher)]
  const details: string[] = []
  if (!view.description.trim()) details.push('no description')
  details.push(
    view.viewer?.knownLikers?.length || hasRecommenders
      ? 'known recommenders'
      : view.likeCount
        ? 'recommendations, none known'
        : 'no recommendations',
  )
  if (view.publisher?.viewer?.subscription) details.push('subscribed')
  return [tags, details]
}

function publicationTags(view: Publication): Tags {
  const tags = [colorTag(view), view.logo ? 'logo' : 'no logo']
  const details: string[] = []
  if (!view.description?.trim()) details.push('no description')
  details.push(
    view.viewer?.knownSubscriberCount
      ? 'known subscribers'
      : view.subscriptionCount
        ? 'subscribers, none known'
        : 'no subscribers',
  )
  if (view.viewer?.subscription) details.push('subscribed')
  if (!getAtmosphereProvider(view.providerId)) details.push('no app name')
  return [tags, details]
}

function galleryTags(view: Gallery): Tags {
  const count = Math.max(getGalleryImages(view).length, view.photoCount ?? 0)
  const tags = [
    count === 1 ? '1 photo' : count <= 4 ? '2–4 photos' : '5+ photos',
  ]
  const details: string[] = []
  if (!view.description.trim()) {
    details.push(view.title ? 'title as caption' : 'no caption')
  }
  if (!getAtmosphereProvider(view.providerId)) details.push('no app name')
  return [tags, details]
}

function livestreamTags(view: LivestreamView): Tags {
  const tags = [isLive(view) ? 'live' : 'ended']
  if (!view.image) tags.push('no thumbnail')
  return [tags, view.description ? [] : ['no description']]
}

function contentTags(content: AtmosphereContent, hasRecommenders = false) {
  switch (content.type) {
    case 'article':
      return articleTags(content.view, hasRecommenders)
    case 'publication':
      return publicationTags(content.view)
    case 'gallery':
      return galleryTags(content.view)
    case 'livestream':
      return livestreamTags(content.view)
  }
}

function postTags(content: AtmosphereContent): Tags {
  const [tags, details] = contentTags(content)
  return [[content.type, ...tags], details]
}

function withTags([tags, details]: Tags) {
  return {tags, details}
}

const COLLECTION_LABELS: Record<ActivityCardRow['collection'], string> = {
  [site.standard.document.$type]: 'published',
  [site.standard.graph.recommend.$type]: 'recommended',
  [site.standard.graph.subscription.$type]: 'subscribed',
  [social.grain.gallery.$type]: 'posted a gallery',
  [place.stream.livestream.$type]: 'went live',
}

function rowTags(row: ActivityCardRow): Tags {
  const tags = [COLLECTION_LABELS[row.collection]]
  if (row.grouping === 'actorGroup') tags.push('one person, several items')
  if (row.grouping === 'subjectGroup') tags.push('several people, one item')
  if (row.groupItems) tags.push('list below')
  const details: string[] = []
  if (row.otherActorCount) details.push('“and others”')
  if (row.moderation.blur) details.push('content warning')
  return [tags, details]
}

function featuredAppTags(item: FeaturedApp): Tags {
  const details: string[] = []
  if (!item.description) details.push('no description')
  if (!item.logo) details.push('no logo')
  if (shouldShowKnownFollowers(item.profile?.viewer?.knownFollowers)) {
    details.push('known followers')
  }
  return [[item.backgroundImage ? 'banner' : 'no banner'], details]
}

function listedAppTags(item: ListedApp): Tags {
  const tags = [
    item.description ? 'description' : 'no description',
    item.logo ? 'logo' : 'no logo',
  ]
  const details = shouldShowKnownFollowers(item.profile?.viewer?.knownFollowers)
    ? ['known followers']
    : []
  return [tags, details]
}

/** Content that renders inside a post, or undefined for any other post. */
function getPostContent(post: PostView) {
  return bsky.isType(app.bsky.embed.external.view, post.embed)
    ? getAtmosphereEmbedContent(post.embed)
    : undefined
}

/** Cached posts with an Atmosphere card embed, from any feed or thread. */
function useCachedAtmospherePosts() {
  const queryClient = useQueryClient()
  const [posts] = useState(() => {
    const found = new Map<string, PostView>()
    const visit = (value: unknown, depth: number) => {
      if (!value || typeof value !== 'object' || depth > 12) return
      if (Array.isArray(value)) {
        for (const item of value) visit(item, depth + 1)
        return
      }
      const post = value as PostView
      if (
        typeof post.uri === 'string' &&
        post.record &&
        post.embed &&
        !found.has(post.uri) &&
        getPostContent(post)
      ) {
        found.set(post.uri, post)
        return
      }
      for (const child of Object.values(value)) visit(child, depth + 1)
    }
    for (const query of queryClient.getQueryCache().getAll()) {
      visit(query.state.data, 0)
    }
    return [...found.values()]
  })
  return posts
}

/**
 * Groups candidates by section and tags, keeping the first real card of each
 * and counting the details of every real one.
 */
function group(candidates: Candidate[]) {
  const variants = new Map<string, Variant>()
  for (const {details = [], ...candidate} of candidates) {
    const key = `${candidate.section}:${candidate.tags.join('|')}`
    let variant = variants.get(key)
    if (variant?.changed && !candidate.changed) {
      // A real card replaces a made-up one.
      variant = undefined
    }
    if (!variant) {
      variant = {...candidate, key, count: 0, details: {}}
      variants.set(key, variant)
    } else if (candidate.changed) {
      continue
    }
    if (candidate.changed) continue
    variant.count++
    for (const detail of details) {
      variant.details[detail] = (variant.details[detail] ?? 0) + 1
    }
  }
  return [...variants.values()]
}

function ContentCard({
  content,
  hasRecommenders,
}: {
  content: AtmosphereContent
  hasRecommenders?: boolean
}) {
  return (
    <View style={[a.px_lg, a.py_md]}>
      <ActivityContentCard
        content={content}
        recommenders={
          hasRecommenders && content.type === 'article'
            ? {
                actors: content.view.associatedProfiles?.slice(0, 1) ?? [],
                actorCount: 1,
              }
            : undefined
        }
      />
    </View>
  )
}

function CarouselCard({children}: {children: React.ReactNode}) {
  return (
    <View style={[a.px_lg, a.py_md, a.flex_row]}>
      <View style={{width: CAROUSEL_CARD_WIDTH}}>{children}</View>
    </View>
  )
}

/** Articles, publications and galleries that change one property each. */
function contentEdits(content: AtmosphereContent) {
  const edits: {changed: string; content: AtmosphereContent}[] = []
  const legible = {accent: '#1f3d2b', accentForeground: '#f4f1e8'}
  const illegible = {accent: '#eeeeee', accentForeground: '#ffffff'}
  switch (content.type) {
    case 'article': {
      const view = content.view
      const publisher = view.publisher
      const withTheme = (theme: typeof legible | undefined) =>
        publisher && {...publisher, theme}
      const edit = (changed: string, next: Partial<Article>) =>
        edits.push({
          changed,
          content: {type: 'article', view: {...view, ...next}},
        })
      edit('image removed', {image: undefined})
      if (publisher) {
        edit('image removed, publication colors set', {
          image: undefined,
          publisher: withTheme(legible),
        })
        edit('image removed, low-contrast publication colors', {
          image: undefined,
          publisher: withTheme(illegible),
        })
        edit('image removed, publication colors cleared', {
          image: undefined,
          publisher: withTheme(undefined),
        })
        edit('publication removed', {publisher: undefined})
        edit('subscribed', {
          publisher: {
            ...publisher,
            viewer: {
              subscription: `at://${view.associatedProfiles?.[0]?.did ?? 'did:plc:storybook'}/${site.standard.graph.subscription.$type}/storybook`,
            },
          },
        })
      }
      edit('publication removed, image removed', {
        image: undefined,
        publisher: undefined,
      })
      edit('description cleared', {description: ''})
      edit('recommendations cleared', {likeCount: 0, viewer: {}})
      break
    }
    case 'publication': {
      const view = content.view
      const edit = (changed: string, next: Partial<Publication>) =>
        edits.push({
          changed,
          content: {type: 'publication', view: {...view, ...next}},
        })
      edit('publication colors set', {theme: legible})
      edit('low-contrast publication colors', {theme: illegible})
      edit('publication colors cleared', {theme: undefined})
      edit('logo removed', {logo: undefined})
      edit('description cleared', {description: ''})
      edit('subscribers cleared', {
        subscriptionCount: 0,
        subscribers: [],
        viewer: {},
      })
      edit('subscribed', {
        viewer: {
          ...view.viewer,
          subscription: `at://${view.associatedProfiles?.[0]?.did ?? 'did:plc:storybook'}/${site.standard.graph.subscription.$type}/storybook`,
        },
      })
      break
    }
    case 'gallery': {
      const view = content.view
      const images = getGalleryImages(view)
      const edit = (changed: string, next: Partial<Gallery>) =>
        edits.push({
          changed,
          content: {type: 'gallery', view: {...view, ...next}},
        })
      edit('one photo kept', {items: images.slice(0, 1), photoCount: 1})
      if (images.length) {
        edit('photos repeated to 7', {
          items: Array.from({length: 7}, (_, i) => images[i % images.length]),
          photoCount: 7,
        })
      }
      edit('description cleared', {description: ''})
      edit('description and title cleared', {description: '', title: ''})
      break
    }
    case 'livestream':
      break
  }
  return edits
}

function livestreamEdits(view: LivestreamView) {
  const start = new Date(view.startedAt ?? view.createdAt ?? Date.now())
  const ended: LivestreamView = {
    ...view,
    active: false,
    endedAt: new Date(
      start.getTime() + 95 * 60_000,
    ).toISOString() as LivestreamView['endedAt'],
  }
  return [
    {changed: 'stream ended', view: ended},
    {
      changed: 'stream ended, thumbnail removed',
      view: {...ended, image: undefined},
    },
    {
      changed: 'stream ended, description cleared',
      view: {...ended, description: ''},
    },
  ]
}

function useCandidates() {
  const moderationOpts = useModerationOpts()
  const {data: activity} = useActivityFeedQuery()
  const {data: explore} = useAtmosphereExploreQuery()
  const {data: apps} = useAtmosphereAppsQuery()
  const {data: recommendedPublications} = useRecommendedPublicationsQuery()
  const posts = useCachedAtmospherePosts()

  const rows: ActivityFeedRow[] = activity?.pages.flat() ?? []
  const livestreams: Livestream[] = activity?.livestreams ?? []
  const candidates: Candidate[] = []
  const contents: AtmosphereContent[] = []

  const addContent = (content: AtmosphereContent, hasRecommenders = false) => {
    contents.push(content)
    candidates.push({
      section: content.type,
      ...withTags(contentTags(content, hasRecommenders)),
      render: () => (
        <ContentCard content={content} hasRecommenders={hasRecommenders} />
      ),
    })
  }

  for (const row of rows) {
    if (row.kind === 'activity' && row.row.kind === 'card') {
      const card = row.row
      const hasRecommenders = card.related.some(
        related => related.collection === site.standard.graph.recommend.$type,
      )
      addContent(card.content, hasRecommenders)
      for (const item of card.groupItems?.slice(1) ?? []) {
        addContent(item.content)
      }
      candidates.push({
        section: 'activityRow',
        ...withTags(rowTags(card)),
        render: () => <ActivityRow row={card} position={1} divider={false} />,
      })
    } else if (row.kind === 'recommended') {
      const {item, eyebrow} = row
      addContent(item.content)
      candidates.push({
        section: 'recommended',
        tags: [
          eyebrow ? 'mixed into activity' : 'after activity',
          item.content.type,
        ],
        render: () => (
          <View style={[a.gap_md, a.px_lg, a.py_md]}>
            {eyebrow && (
              <RecommendedEyebrow
                contentType={item.content.type}
                feedContext={item.feedContext}
              />
            )}
            <ActivityContentCard
              content={item.content}
              enableAuthorBylineFallback
            />
          </View>
        ),
      })
    }
  }

  for (const livestream of livestreams) {
    candidates.push({
      section: 'livestream',
      ...withTags(livestreamTags(livestream.view)),
      render: () => (
        <View style={[a.px_lg, a.py_md]}>
          <LivestreamCard content={livestream} />
        </View>
      ),
    })
  }
  if (livestreams.length) {
    candidates.push({
      section: 'liveNow',
      tags: [livestreams.length === 1 ? '1 stream' : 'several streams'],
      render: () => <LiveNowRow livestreams={livestreams} />,
    })
    candidates.push({
      section: 'liveNow',
      tags: [livestreams.length === 1 ? 'several streams' : '1 stream'],
      changed:
        livestreams.length === 1
          ? 'stream repeated to 3'
          : 'all but the first stream removed',
      render: () => (
        <LiveNowRow
          livestreams={
            livestreams.length === 1
              ? [livestreams[0], livestreams[0], livestreams[0]]
              : livestreams.slice(0, 1)
          }
        />
      ),
    })
    for (const {changed, view} of livestreamEdits(livestreams[0].view)) {
      const content: Livestream = {type: 'livestream', view}
      candidates.push({
        section: 'livestream',
        ...withTags(livestreamTags(view)),
        changed,
        render: () => (
          <View style={[a.px_lg, a.py_md]}>
            <LivestreamCard content={content} />
          </View>
        ),
      })
    }
  }

  explore?.apps.forEach((item, position) => {
    const metric = getAppMetric({app: item, position})
    candidates.push({
      section: 'featuredApp',
      ...withTags(featuredAppTags(item)),
      render: () => (
        <CarouselCard>
          <AppCard
            app={{...item, $type: undefined, banner: item.backgroundImage}}
            metric={metric}
          />
        </CarouselCard>
      ),
    })
  })
  const firstFeatured = explore?.apps[0]
  if (firstFeatured) {
    const metric = getAppMetric({app: firstFeatured, position: 0})
    const edits: {changed: string; item: FeaturedApp}[] = [
      {
        changed: 'banner removed',
        item: {...firstFeatured, backgroundImage: undefined},
      },
      {
        changed: 'description cleared',
        item: {...firstFeatured, description: ''},
      },
    ]
    for (const {changed, item} of edits) {
      candidates.push({
        section: 'featuredApp',
        ...withTags(featuredAppTags(item)),
        changed,
        render: () => (
          <CarouselCard>
            <AppCard
              app={{...item, $type: undefined, banner: item.backgroundImage}}
              metric={metric}
            />
          </CarouselCard>
        ),
      })
    }
  }

  apps?.apps.forEach((item, position) => {
    const metric = getAppMetric({app: item, position})
    candidates.push({
      section: 'listedApp',
      ...withTags(listedAppTags(item)),
      render: () => (
        <View style={[a.px_lg, a.py_md]}>
          <AppCardCompact app={item} metric={metric} />
        </View>
      ),
    })
  })
  const firstListed = apps?.apps[0]
  if (firstListed) {
    const metric = getAppMetric({app: firstListed, position: 0})
    const edits: {changed: string; item: ListedApp}[] = [
      {changed: 'description cleared', item: {...firstListed, description: ''}},
      {changed: 'logo removed', item: {...firstListed, logo: undefined}},
    ]
    for (const {changed, item} of edits) {
      candidates.push({
        section: 'listedApp',
        ...withTags(listedAppTags(item)),
        changed,
        render: () => (
          <View style={[a.px_lg, a.py_md]}>
            <AppCardCompact app={item} metric={metric} />
          </View>
        ),
      })
    }
  }

  const publications = [
    ...(recommendedPublications?.items.map(item => item.content.view) ?? []),
    ...(explore?.publications.items.map(item => item.view) ?? []).filter(view =>
      bsky.isType(app.bsky.embed.external.viewArticlePublication, view),
    ),
  ] as Publication[]
  for (const view of publications) {
    contents.push({type: 'publication', view})
    candidates.push({
      section: 'recommendedPublication',
      ...withTags(publicationTags(view)),
      render: () => (
        <CarouselCard>
          <PublicationCard view={view} style={a.flex_grow} />
        </CarouselCard>
      ),
    })
  }

  for (const post of posts) {
    const content = getPostContent(post)
    if (!content || !moderationOpts) continue
    candidates.push({
      section: 'post',
      ...withTags(postTags(content)),
      render: () => <PostCard post={post} />,
    })
  }

  /*
   * Made-up variants: the first real card of each type with one property
   * changed. `group` drops any that match a real card's tags.
   */
  for (const type of ['article', 'publication', 'gallery'] as const) {
    const base = contents.find(content => content.type === type)
    if (!base) continue
    for (const {changed, content} of contentEdits(base)) {
      candidates.push({
        section: type,
        ...withTags(contentTags(content)),
        changed,
        render: () => <ContentCard content={content} />,
      })
    }
  }

  // Each content type inside a post, borrowing a real post for the rest.
  const host = posts[0]
  if (host && bsky.isType(app.bsky.embed.external.view, host.embed)) {
    const embed = host.embed
    const examples: AtmosphereContent[] = []
    for (const type of ['article', 'publication', 'gallery'] as const) {
      const real = contents.filter(content => content.type === type)
      examples.push(...real.slice(0, 1))
    }
    const article = contents.find(content => content.type === 'article')
    if (article && article.type === 'article') {
      examples.push({
        type: 'article',
        view: {...article.view, image: undefined},
      })
    }
    for (const content of examples) {
      const post: PostView = {
        ...host,
        embed: {
          ...embed,
          data: {
            ...content.view,
            $type: {
              article: app.bsky.embed.external.viewArticle.$type,
              publication: app.bsky.embed.external.viewArticlePublication.$type,
              gallery: app.bsky.embed.external.viewGallery.$type,
              livestream: app.bsky.embed.external.viewLivestream.$type,
            }[content.type],
          },
        } as PostView['embed'],
      }
      if (!getPostContent(post)) continue
      candidates.push({
        section: 'post',
        ...withTags(postTags(content)),
        changed: `post’s card replaced with a real ${content.type} card`,
        render: () => <PostCard post={post} />,
      })
    }
  }

  return {
    variants: group(candidates),
    isLoading: !activity || !explore || !apps,
  }
}

function PostCard({post}: {post: PostView}) {
  const moderationOpts = useModerationOpts()
  if (!moderationOpts) return null
  return (
    <PostFeedItem
      post={post}
      rootPost={post}
      record={post.record as app.bsky.feed.post.Main}
      reason={undefined}
      moderation={moderatePost(post, moderationOpts)}
      parentAuthor={undefined}
      showReplyTo={false}
      feedContext={undefined}
      reqId={undefined}
      hideTopBorder
    />
  )
}

type Frame = {x: number; y: number; width: number; height: number}

type DebugApi = {
  /** Variants in display order, without their render functions. */
  list: () => Omit<Variant, 'render'>[]
  /**
   * Shows only `key`'s card, full width, or every card if null. `offset`
   * scrolls a tall card up within a `clip`-tall window.
   */
  focus: (key: string | null, offset?: number, clip?: number) => void
  setTheme: (theme: 'light' | 'dim' | 'dark') => void
  /** Where the focused card is in the window, and its full height. */
  frame?: Frame
  fullHeight?: number
}

declare global {
  var __atmosphereCardVariations: DebugApi | undefined
}

/** Every Atmosphere card shape in the live data, for manual QA. */
export function CardVariationsStorybook() {
  const t = useTheme()
  const {variants, isLoading} = useCandidates()
  const {setColorMode, setDarkTheme} = useSetThemePrefs()
  const [focus, setFocus] = useState<{
    key: string
    offset: number
    clip: number
  } | null>(null)
  const clipRef = useRef<React.ComponentRef<typeof View>>(null)

  const sorted = SECTIONS.flatMap(section =>
    variants
      .filter(variant => variant.section === section.id)
      .sort(
        (x, y) =>
          Number(!!x.changed) - Number(!!y.changed) || y.count - x.count,
      ),
  )

  useEffect(() => {
    // One object for the story's life, so a running script keeps its handle.
    const api = (globalThis.__atmosphereCardVariations ??= {} as DebugApi)
    api.list = () => sorted.map(({render: _render, ...rest}) => rest)
    api.focus = (key, offset = 0, clip = 0) => {
      api.frame = undefined
      api.fullHeight = undefined
      setFocus(key ? {key, offset, clip} : null)
    }
    api.setTheme = theme => {
      if (theme === 'light') {
        setColorMode('light')
      } else {
        setDarkTheme(theme)
        setColorMode('dark')
      }
    }
  })
  useEffect(
    () => () => {
      globalThis.__atmosphereCardVariations = undefined
    },
    [],
  )

  const focused = focus && sorted.find(variant => variant.key === focus.key)
  if (focus && focused) {
    return (
      <View
        // Remounts for each capture, so its layout callback always runs.
        key={`${focus.key}:${focus.offset}:${focus.clip}`}
        ref={clipRef}
        collapsable={false}
        onLayout={() => {
          clipRef.current?.measureInWindow((x, y, width, height) => {
            const api = globalThis.__atmosphereCardVariations
            if (api) api.frame = {x, y, width, height}
          })
        }}
        style={[
          a.overflow_hidden,
          t.atoms.bg,
          {
            marginHorizontal: -a.px_xl.paddingLeft,
            marginTop: -a.pt_xl.paddingTop,
          },
          focus.clip ? {height: focus.clip} : undefined,
        ]}>
        <View
          key={focused.key}
          onLayout={event => {
            const api = globalThis.__atmosphereCardVariations
            if (api) api.fullHeight = event.nativeEvent.layout.height
          }}
          style={{marginTop: -focus.offset}}>
          {focused.render()}
        </View>
      </View>
    )
  }

  return (
    <View testID="atmosphereCardVariations" style={[a.gap_5xl]}>
      <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_medium]}>
        {isLoading
          ? 'Loading Atmosphere data…'
          : `${sorted.length} shapes from this account’s Atmosphere data. Made-up shapes change one property of a real card.`}
      </Text>
      {SECTIONS.map(section => {
        const items = sorted.filter(variant => variant.section === section.id)
        if (!items.length) return null
        return (
          <View key={section.id} style={[a.gap_lg]}>
            <H2>{section.title}</H2>
            {items.map(variant => (
              <View key={variant.key} style={[a.gap_sm]}>
                <Text style={[a.text_sm, a.font_bold, t.atoms.text]}>
                  {variant.tags.join(' · ')}
                </Text>
                <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
                  {variant.changed
                    ? `Not in live data: ${variant.changed}`
                    : [
                        `${variant.count} in live data`,
                        ...Object.entries(variant.details).map(
                          ([detail, n]) => `${n} ${detail}`,
                        ),
                      ].join(' · ')}
                </Text>
                <View style={{marginHorizontal: -a.px_xl.paddingLeft}}>
                  {variant.render()}
                </View>
                <Button
                  label="Show alone"
                  size="tiny"
                  color="secondary"
                  onPress={() =>
                    setFocus({key: variant.key, offset: 0, clip: 0})
                  }>
                  <ButtonText>Show alone</ButtonText>
                </Button>
              </View>
            ))}
          </View>
        )
      })}
    </View>
  )
}
