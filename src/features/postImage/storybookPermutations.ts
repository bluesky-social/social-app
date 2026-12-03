/*
 * Posts for the "Post image" Storybook page, one for each case the story
 * image has to draw. The page captures every one on the day and night skies,
 * shows the results, and saves them as PNGs (see `PostImageStorybook`).
 *
 * To cover a new case, add an entry to `PERMUTATIONS` built with the helpers
 * below. Give it a unique kebab-case `id`, since it names the saved files.
 * Images come from the app's own assets, so nothing loads from the network
 * except the GIF and video links' players, which the story never plays.
 */
import {Asset} from 'expo-asset'
import {Client} from '@atproto/lex'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'

import {type ThreadItemPostNumbering} from '#/screens/PostThread/components/ThreadItemPostNumber'
import {type app} from '#/lexicons'

export type Permutation = {
  /** Unique, kebab-case. Names the saved files: `<id>-day.png`. */
  id: string
  /** What the case is, shown over its images. */
  name: string
  group: PermutationGroup
  post: app.bsky.feed.defs.PostView
  /** Where the post sits in its author's thread, as the share sheet passes it. */
  postNumbering?: ThreadItemPostNumbering
}

export const PERMUTATION_GROUPS = [
  'Text',
  'Photos',
  'Video and GIFs',
  'Links',
  'Quotes',
  'Threads',
  'Authors',
  'Records',
  'Moderation',
] as const

export type PermutationGroup = (typeof PERMUTATION_GROUPS)[number]

/** Asset URLs are always absolute, which the lexicon type can't know. */
function assetUri(module: number) {
  return Asset.fromModule(module).uri as `${string}:${string}`
}

const LANDSCAPE = assetUri(require('../../../assets/kawaii.png')) // 1920x1080
const PHOTO = assetUri(require('../../../assets/images/welcome-modal-bg.jpg')) // 1432x1025
const PORTRAIT = assetUri(
  require('../../../assets/images/chat-mobile-bg-light.webp'),
) // 393x814
const AVATAR = assetUri(require('../../../assets/logo.png'))
const OTHER_AVATAR = assetUri(
  require('../../../assets/images/share_instagram.png'),
)

const DATE = '2026-11-24T18:30:00.000Z'
const CID = 'bafyreie5737gdxlw5i64vzichcalba3z2v5n6icifvx5xytvske7mr3hpm'

let lastId = 0
function nextId() {
  lastId += 1
  return `3storybook${lastId.toString().padStart(4, '0')}`
}

function did(name: string) {
  return `did:plc:${name.replace(/[^a-z0-9]/g, '').padEnd(24, 'x')}`
}

function author({
  handle = 'alice.example.com',
  displayName = 'Alice Example',
  avatar = AVATAR,
  verified = false,
  labeler = false,
  labels = [],
}: {
  handle?: string
  displayName?: string
  avatar?: string
  verified?: boolean
  labeler?: boolean
  labels?: string[]
} = {}): app.bsky.actor.defs.ProfileViewBasic {
  const authorDid = did(handle)
  return {
    $type: 'app.bsky.actor.defs#profileViewBasic',
    did: authorDid,
    handle,
    displayName,
    avatar,
    associated: labeler ? {labeler: true} : undefined,
    labels: labels.map(val => label(authorDid, val)),
    verification: verified
      ? {
          verifications: [],
          verifiedStatus: 'valid',
          trustedVerifierStatus: 'none',
        }
      : undefined,
    viewer: {},
  } as app.bsky.actor.defs.ProfileViewBasic
}

/**
 * A label from the app's own labeler, which applies to everyone, so these
 * cases test the share check whatever account is signed in.
 */
function label(uri: string, val: string) {
  return {src: Client.appLabelers[0], uri, val, cts: DATE}
}

const ALICE = author()
const BOB = author({
  handle: 'bob.example.com',
  displayName: 'Bob',
  avatar: OTHER_AVATAR,
})

/**
 * Text with its links, mentions and hashtags marked, as the composer would.
 * Mentions get a made-up DID, since there's no one to look up.
 */
function richText(text: string) {
  const rt = new RichTextAPI({text})
  rt.detectFacetsWithoutResolution()
  const facets = rt.facets?.map(facet => ({
    ...facet,
    features: facet.features.map(feature =>
      'did' in feature ? {...feature, did: did(String(feature.did))} : feature,
    ),
  }))
  return {text: rt.text, facets}
}

function post({
  text = '',
  by = ALICE,
  embed,
  likes = 128,
  replies = 12,
  reposts = 34,
  labels = [],
}: {
  text?: string
  by?: app.bsky.actor.defs.ProfileViewBasic
  embed?: app.bsky.feed.defs.PostView['embed']
  likes?: number
  replies?: number
  reposts?: number
  labels?: string[]
}): app.bsky.feed.defs.PostView {
  const uri = `at://${by.did}/app.bsky.feed.post/${nextId()}`
  return {
    $type: 'app.bsky.feed.defs#postView',
    uri,
    cid: CID,
    author: by,
    record: {
      $type: 'app.bsky.feed.post',
      createdAt: DATE,
      ...richText(text),
    },
    embed,
    likeCount: likes,
    replyCount: replies,
    repostCount: reposts,
    quoteCount: 0,
    indexedAt: DATE,
    labels: labels.map(val => label(uri, val)),
    viewer: {},
  } as app.bsky.feed.defs.PostView
}

/** Width and height of each photo. The image drawn depends on the shape. */
function images(...sizes: [number, number][]) {
  return {
    $type: 'app.bsky.embed.images#view',
    images: sizes.map(([width, height]) => {
      const src = width < height ? PORTRAIT : width > height ? LANDSCAPE : PHOTO
      return {
        thumb: src,
        fullsize: src,
        alt: 'A photo',
        aspectRatio: {width, height},
      }
    }),
  } as app.bsky.embed.images.View & {$type: 'app.bsky.embed.images#view'}
}

function gallery(count: number) {
  return {
    $type: 'app.bsky.embed.gallery#view',
    items: Array.from({length: count}, (_, i) => ({
      $type: 'app.bsky.embed.gallery#viewImage',
      thumbnail: i % 2 ? PHOTO : LANDSCAPE,
      fullsize: i % 2 ? PHOTO : LANDSCAPE,
      alt: 'A photo',
      aspectRatio:
        i % 2 ? {width: 1432, height: 1025} : {width: 1920, height: 1080},
    })),
  } as app.bsky.embed.gallery.View & {$type: 'app.bsky.embed.gallery#view'}
}

function video({
  width = 1920,
  height = 1080,
  thumbnail = true,
  gif = false,
}: {
  width?: number
  height?: number
  thumbnail?: boolean
  gif?: boolean
} = {}) {
  return {
    $type: 'app.bsky.embed.video#view',
    cid: CID,
    playlist: 'https://video.example.com/playlist.m3u8',
    thumbnail: thumbnail ? (width < height ? PORTRAIT : LANDSCAPE) : undefined,
    aspectRatio: {width, height},
    presentation: gif ? 'gif' : undefined,
  } as app.bsky.embed.video.View & {$type: 'app.bsky.embed.video#view'}
}

function link({
  uri = 'https://example.com/articles/a-very-good-read',
  title = 'A very good read about something interesting',
  description = 'The first few lines of the article, as the site describes it.',
  thumb = LANDSCAPE,
  labels = [],
  associatedRefs,
}: {
  uri?: string
  title?: string
  description?: string
  /** `null` for a card without an image. */
  thumb?: string | null
  labels?: string[]
  associatedRefs?: {uri: string; cid: string}[]
} = {}) {
  return {
    $type: 'app.bsky.embed.external#view',
    external: {
      uri,
      title,
      description,
      thumb: thumb ?? undefined,
      labels: labels.map(val => label(uri, val)),
      associatedRefs,
    },
  } as app.bsky.embed.external.View & {$type: 'app.bsky.embed.external#view'}
}

/** A post as another post embeds it. */
function quoted({
  text = 'The post being quoted, with a few words of its own.',
  by = BOB,
  embeds,
  numbering,
  labels = [],
}: {
  text?: string
  by?: app.bsky.actor.defs.ProfileViewBasic
  embeds?: app.bsky.embed.record.ViewRecord['embeds']
  numbering?: ThreadItemPostNumbering
  labels?: string[]
} = {}) {
  const uri = `at://${by.did}/app.bsky.feed.post/${nextId()}`
  return {
    $type: 'app.bsky.embed.record#viewRecord',
    uri,
    cid: CID,
    author: by,
    value: {$type: 'app.bsky.feed.post', createdAt: DATE, ...richText(text)},
    embeds,
    labels: labels.map(val => label(uri, val)),
    indexedAt: DATE,
    likeCount: 4,
    replyCount: 1,
    repostCount: 0,
    quoteCount: 1,
    ...numbering,
  } as app.bsky.embed.record.ViewRecord & {
    $type: 'app.bsky.embed.record#viewRecord'
  }
}

function quote(record: unknown) {
  return {
    $type: 'app.bsky.embed.record#view',
    record,
  } as app.bsky.embed.record.View & {$type: 'app.bsky.embed.record#view'}
}

function quoteWithMedia(
  record: unknown,
  media: app.bsky.embed.recordWithMedia.View['media'],
) {
  return {
    $type: 'app.bsky.embed.recordWithMedia#view',
    record: {record},
    media,
  } as app.bsky.embed.recordWithMedia.View & {
    $type: 'app.bsky.embed.recordWithMedia#view'
  }
}

const SHORT = 'Just setting up my sky.'
const MEDIUM =
  'Spent the afternoon walking along the water and watching the clouds roll in. Good day for it, and the light was something else.'
const LONG =
  'This is about as long as a post gets. It keeps going for a while, past where a short post would stop, so the text has to wrap over many lines and take up most of the card. Does the card still fit? Do the photos shrink, or does the text get cut off cleanly at the right line?'
const FACETS =
  'Read this from @bob.example.com: https://example.com/articles/a-very-good-read-with-a-long-address #skies #photography'

export const PERMUTATIONS: Permutation[] = [
  // Text
  {
    id: 'text-short',
    name: 'Short text',
    group: 'Text',
    post: post({text: SHORT}),
  },
  {
    id: 'text-medium',
    name: 'Medium text',
    group: 'Text',
    post: post({text: MEDIUM}),
  },
  {
    id: 'text-long',
    name: 'Longest text (300 characters)',
    group: 'Text',
    post: post({text: LONG}),
  },
  {
    id: 'text-facets',
    name: 'Link, mention and hashtags',
    group: 'Text',
    post: post({text: FACETS}),
  },
  {
    id: 'text-many-lines',
    name: 'Many short lines',
    group: 'Text',
    post: post({
      text: 'one\ntwo\nthree\nfour\nfive\nsix\nseven\neight\nnine\nten',
    }),
  },
  {
    id: 'text-emoji',
    name: 'Only emoji',
    group: 'Text',
    post: post({text: '🌤️☁️🦋'}),
  },
  {
    id: 'text-rtl',
    name: 'Right-to-left text',
    group: 'Text',
    post: post({text: 'السماء صافية اليوم، والغيوم تتحرك ببطء فوق البحر.'}),
  },
  {
    id: 'text-cjk',
    name: 'CJK text',
    group: 'Text',
    post: post({
      text: '今日は空がとてもきれいでした。雲がゆっくり流れていきます。',
    }),
  },
  {
    id: 'text-zero-counts',
    name: 'No likes, replies or reposts',
    group: 'Text',
    post: post({text: SHORT, likes: 0, replies: 0, reposts: 0}),
  },
  {
    id: 'text-huge-counts',
    name: 'Huge counts',
    group: 'Text',
    post: post({text: SHORT, likes: 1234567, replies: 45678, reposts: 987654}),
  },

  // Photos
  {
    id: 'photo-landscape',
    name: 'One landscape photo',
    group: 'Photos',
    post: post({text: SHORT, embed: images([1920, 1080])}),
  },
  {
    id: 'photo-portrait',
    name: 'One portrait photo',
    group: 'Photos',
    post: post({text: SHORT, embed: images([393, 814])}),
  },
  {
    id: 'photo-very-tall',
    name: 'One very tall photo (1:3)',
    group: 'Photos',
    post: post({text: SHORT, embed: images([400, 1200])}),
  },
  {
    id: 'photo-panorama',
    name: 'One panorama (4:1)',
    group: 'Photos',
    post: post({text: SHORT, embed: images([4000, 1000])}),
  },
  {
    id: 'photo-square',
    name: 'One square photo',
    group: 'Photos',
    post: post({text: SHORT, embed: images([1000, 1000])}),
  },
  {
    id: 'photo-no-text',
    name: 'Photo without text',
    group: 'Photos',
    post: post({embed: images([1920, 1080])}),
  },
  {
    id: 'photo-two',
    name: 'Two photos',
    group: 'Photos',
    post: post({text: SHORT, embed: images([1920, 1080], [393, 814])}),
  },
  {
    id: 'photo-three',
    name: 'Three photos',
    group: 'Photos',
    post: post({
      text: SHORT,
      embed: images([1920, 1080], [393, 814], [1000, 1000]),
    }),
  },
  {
    id: 'photo-four',
    name: 'Four photos',
    group: 'Photos',
    post: post({
      text: SHORT,
      embed: images([1920, 1080], [393, 814], [1000, 1000], [1920, 1080]),
    }),
  },
  {
    id: 'photo-gallery',
    name: 'Gallery of seven (first four drawn)',
    group: 'Photos',
    post: post({text: SHORT, embed: gallery(7)}),
  },
  {
    id: 'photo-long-text',
    name: 'Longest text with a tall photo',
    group: 'Photos',
    post: post({text: LONG, embed: images([393, 814])}),
  },

  // Video and GIFs
  {
    id: 'video-landscape',
    name: 'Landscape video',
    group: 'Video and GIFs',
    post: post({text: SHORT, embed: video()}),
  },
  {
    id: 'video-portrait',
    name: 'Portrait video (9:16)',
    group: 'Video and GIFs',
    post: post({text: SHORT, embed: video({width: 1080, height: 1920})}),
  },
  {
    id: 'video-square',
    name: 'Square video',
    group: 'Video and GIFs',
    post: post({text: SHORT, embed: video({width: 1080, height: 1080})}),
  },
  {
    id: 'video-no-thumbnail',
    name: 'Video without a thumbnail',
    group: 'Video and GIFs',
    post: post({text: SHORT, embed: video({thumbnail: false})}),
  },
  {
    id: 'video-gif',
    name: 'Uploaded GIF (video shown as a GIF)',
    group: 'Video and GIFs',
    post: post({text: SHORT, embed: video({gif: true})}),
  },
  {
    id: 'gif-tenor',
    name: 'Tenor GIF link',
    group: 'Video and GIFs',
    post: post({
      text: SHORT,
      embed: link({
        uri: 'https://media.tenor.com/storybookAAAAC/clouds.gif?hh=280&ww=498',
        title: 'Clouds',
        description: 'Alt: Clouds drifting past',
      }),
    }),
  },
  {
    id: 'gif-tall-tenor',
    name: 'Tall Tenor GIF link',
    group: 'Video and GIFs',
    post: post({
      text: SHORT,
      embed: link({
        uri: 'https://media.tenor.com/storybookAAAAC/tall.gif?hh=600&ww=300',
        title: 'Tall',
        description: '',
        thumb: PORTRAIT,
      }),
    }),
  },

  // Links
  {
    id: 'link-article',
    name: 'Link card with an image',
    group: 'Links',
    post: post({text: SHORT, embed: link()}),
  },
  {
    id: 'link-no-image',
    name: 'Link card without an image',
    group: 'Links',
    post: post({text: SHORT, embed: link({thumb: null})}),
  },
  {
    id: 'link-long',
    name: 'Long title and description',
    group: 'Links',
    post: post({
      text: SHORT,
      embed: link({
        title: LONG,
        description: LONG,
      }),
    }),
  },
  {
    id: 'link-no-title',
    name: 'Link without a title or description',
    group: 'Links',
    post: post({
      text: SHORT,
      embed: link({title: '', description: '', thumb: null}),
    }),
  },
  {
    id: 'link-standard-site',
    name: 'standard.site article',
    group: 'Links',
    post: post({
      text: SHORT,
      embed: link({
        uri: 'https://example.com/field-notes/looking-closely',
        title: 'Looking closely',
        associatedRefs: [
          {
            uri: `at://${ALICE.did}/site.standard.document/storybook`,
            cid: CID,
          },
        ],
      }),
    }),
  },
  {
    id: 'link-youtube',
    name: 'YouTube video',
    group: 'Links',
    post: post({
      text: SHORT,
      embed: link({
        uri: 'https://www.youtube.com/watch?v=storybook01',
        title: 'A video about clouds',
      }),
    }),
  },
  {
    id: 'link-youtube-short',
    name: 'YouTube Short',
    group: 'Links',
    post: post({
      text: SHORT,
      embed: link({
        uri: 'https://www.youtube.com/shorts/storybook01',
        title: 'Clouds in a minute',
        thumb: PORTRAIT,
      }),
    }),
  },
  {
    id: 'link-spotify',
    name: 'Spotify track',
    group: 'Links',
    post: post({
      text: SHORT,
      embed: link({
        uri: 'https://open.spotify.com/track/storybook01',
        title: 'Head in the Clouds',
        description: 'Song · Someone · 2026',
        thumb: PHOTO,
      }),
    }),
  },
  {
    id: 'link-with-quote',
    name: 'Link card and a quote',
    group: 'Links',
    post: post({text: SHORT, embed: quoteWithMedia(quoted(), link())}),
  },

  // Quotes
  {
    id: 'quote-text',
    name: 'Quoted post',
    group: 'Quotes',
    post: post({text: SHORT, embed: quote(quoted())}),
  },
  {
    id: 'quote-long',
    name: 'Long quoted post (four lines)',
    group: 'Quotes',
    post: post({text: MEDIUM, embed: quote(quoted({text: LONG}))}),
  },
  {
    id: 'quote-facets',
    name: 'Quoted post with a link, mention and hashtags',
    group: 'Quotes',
    post: post({text: SHORT, embed: quote(quoted({text: FACETS}))}),
  },
  {
    id: 'quote-with-photos',
    name: 'Photos and a quote',
    group: 'Quotes',
    post: post({
      text: SHORT,
      embed: quoteWithMedia(quoted(), images([1920, 1080], [1000, 1000])),
    }),
  },
  {
    id: 'quote-with-video',
    name: 'Video and a quote',
    group: 'Quotes',
    post: post({text: SHORT, embed: quoteWithMedia(quoted(), video())}),
  },
  {
    id: 'quote-of-photo-post',
    name: 'Quoted post with photos',
    group: 'Quotes',
    post: post({
      text: SHORT,
      embed: quote(quoted({embeds: [images([1920, 1080])]})),
    }),
  },
  {
    id: 'quote-of-video-post',
    name: 'Quoted post with a video',
    group: 'Quotes',
    post: post({
      text: SHORT,
      embed: quote(quoted({embeds: [video()]})),
    }),
  },
  {
    id: 'quote-no-text',
    name: 'Quoted post without text',
    group: 'Quotes',
    post: post({
      text: SHORT,
      embed: quote(quoted({text: '', embeds: [images([1920, 1080])]})),
    }),
  },
  {
    id: 'quote-deleted',
    name: 'Quoted post was deleted',
    group: 'Quotes',
    post: post({
      text: SHORT,
      embed: quote({
        $type: 'app.bsky.embed.record#viewNotFound',
        uri: `at://${BOB.did}/app.bsky.feed.post/deleted`,
        notFound: true,
      }),
    }),
  },
  {
    id: 'quote-blocked',
    name: 'Quoted post is blocked',
    group: 'Quotes',
    post: post({
      text: SHORT,
      embed: quote({
        $type: 'app.bsky.embed.record#viewBlocked',
        uri: `at://${BOB.did}/app.bsky.feed.post/blocked`,
        blocked: true,
        author: {did: BOB.did, viewer: {blocking: 'at://block'}},
      }),
    }),
  },

  // Threads
  {
    id: 'thread-first',
    name: 'First post of a thread',
    group: 'Threads',
    post: post({text: SHORT}),
    postNumbering: {opThreadPostIndex: 1, opThreadPostCount: 5},
  },
  {
    id: 'thread-long-text-media',
    name: 'Thread post cut off at six lines, with a photo',
    group: 'Threads',
    post: post({text: LONG, embed: images([1920, 1080])}),
    postNumbering: {opThreadPostIndex: 3, opThreadPostCount: 5},
  },
  {
    id: 'thread-no-text',
    name: 'Thread post without text',
    group: 'Threads',
    post: post({embed: images([1920, 1080])}),
    postNumbering: {opThreadPostIndex: 12, opThreadPostCount: 12},
  },
  {
    id: 'thread-quoted',
    name: 'Quoted post from a thread',
    group: 'Threads',
    post: post({
      text: SHORT,
      embed: quote(
        quoted({numbering: {opThreadPostIndex: 2, opThreadPostCount: 7}}),
      ),
    }),
  },
  {
    id: 'thread-both',
    name: 'Thread post quoting a thread post',
    group: 'Threads',
    post: post({
      text: MEDIUM,
      embed: quote(
        quoted({numbering: {opThreadPostIndex: 4, opThreadPostCount: 4}}),
      ),
    }),
    postNumbering: {opThreadPostIndex: 10, opThreadPostCount: 10},
  },

  // Authors
  {
    id: 'author-verified',
    name: 'Verified author',
    group: 'Authors',
    post: post({text: SHORT, by: author({verified: true})}),
  },
  {
    id: 'author-long-name',
    name: 'Long display name and handle',
    group: 'Authors',
    post: post({
      text: SHORT,
      by: author({
        displayName:
          'A display name that is much too long to fit on one line of the card',
        handle: 'a-very-long-handle-for-testing.bsky.social',
        verified: true,
      }),
    }),
  },
  {
    id: 'author-no-name',
    name: 'No display name',
    group: 'Authors',
    post: post({text: SHORT, by: author({displayName: ''})}),
  },
  {
    id: 'author-emoji-name',
    name: 'Emoji in the display name',
    group: 'Authors',
    post: post({text: SHORT, by: author({displayName: '☁️ Cloud Watcher 🌤️'})}),
  },
  {
    id: 'author-no-avatar',
    name: 'No avatar',
    group: 'Authors',
    post: post({text: SHORT, by: author({avatar: ''})}),
  },
  {
    id: 'author-labeler',
    name: 'Labeler',
    group: 'Authors',
    post: post({text: SHORT, by: author({labeler: true})}),
  },

  // Records
  {
    id: 'record-feed',
    name: 'Feed',
    group: 'Records',
    post: post({
      text: SHORT,
      embed: quote({
        $type: 'app.bsky.feed.defs#generatorView',
        uri: `at://${BOB.did}/app.bsky.feed.generator/clouds`,
        cid: CID,
        did: did('feedgen'),
        creator: BOB,
        displayName: 'Cloud Photos',
        description: 'Photos of clouds, all day.',
        avatar: PHOTO,
        likeCount: 420,
        indexedAt: DATE,
      }),
    }),
  },
  {
    id: 'record-list',
    name: 'List',
    group: 'Records',
    post: post({
      text: SHORT,
      embed: quote({
        $type: 'app.bsky.graph.defs#listView',
        uri: `at://${BOB.did}/app.bsky.graph.list/clouds`,
        cid: CID,
        creator: BOB,
        name: 'Cloud people',
        purpose: 'app.bsky.graph.defs#curatelist',
        indexedAt: DATE,
      }),
    }),
  },

  // Moderation. These can't be shared, so the share sheet never offers them.
  {
    id: 'moderation-post-label',
    name: 'Post labeled adult (not shareable)',
    group: 'Moderation',
    post: post({text: SHORT, embed: images([1920, 1080]), labels: ['porn']}),
  },
  {
    id: 'moderation-logged-out',
    name: 'Author hidden from logged-out people (not shareable)',
    group: 'Moderation',
    post: post({text: SHORT, by: author({labels: ['!no-unauthenticated']})}),
  },
  {
    id: 'moderation-link-label',
    name: 'Link card labeled (not shareable)',
    group: 'Moderation',
    post: post({text: SHORT, embed: link({labels: ['porn']})}),
  },
  {
    id: 'moderation-quote-label',
    name: 'Quoted post labeled (not shareable)',
    group: 'Moderation',
    post: post({text: SHORT, embed: quote(quoted({labels: ['porn']}))}),
  },
]
