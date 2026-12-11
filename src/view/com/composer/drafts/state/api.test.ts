import {RichText} from '@bsky/sdk/richtext'
import {beforeEach, describe, expect, it, jest} from '@jest/globals'

const env = {IS_WEB: false, IS_WEB_SAFARI: false}
jest.mock('#/env', () => ({
  get IS_WEB() {
    return env.IS_WEB
  },
  get IS_WEB_SAFARI() {
    return env.IS_WEB_SAFARI
  },
}))
jest.mock('#/lib/deviceName', () => ({getDeviceName: () => 'Test Device'}))
jest.mock('#/analytics/identifiers', () => ({getDeviceId: () => 'device-id'}))
jest.mock('#/lib/media/manip', () => ({
  downloadAndResize: jest.fn(() => Promise.resolve(undefined)),
  getImageDim: jest.fn(() => Promise.resolve({width: 0, height: 0})),
}))
jest.mock('#/state/gallery', () => ({
  createComposerImage: jest.fn(),
  createInitialImages: jest.fn(),
}))
jest.mock('#/view/com/composer/state/composer', () => ({
  LEGACY_IMAGES_EMBED_MAX: 4,
}))
jest.mock('./storage', () => ({mediaExists: () => true}))
jest.mock('./logger', () => ({
  logger: {debug: jest.fn(), error: jest.fn(), warn: jest.fn()},
}))

import {getFileSlug, type LinkResolvers, resolveGif} from '#/lib/api/resolve'
import {parseKlipyGif} from '#/lib/strings/embed-player'
import {type ComposerState} from '#/view/com/composer/state/composer'
import {type AnalyticsContextType} from '#/analytics'
import {type Gif} from '#/features/gifPicker/types'
import {type app} from '#/lexicons'
import {
  composerStateToDraft,
  draftToComposerPosts,
  draftViewToSummary,
} from './api'

const clients = {} as LinkResolvers
const analytics = {logger: {warn: jest.fn()}} as unknown as AnalyticsContextType
const KLIPY = 'https://static.klipy.com/ii/abc123/73/ac'

function makeGif(
  url: string,
  dims: [number, number],
  extra?: Partial<Gif['media_formats']>,
): Gif {
  const m = {url, dims, duration: 2, size: 500}
  return {
    id: 'gif-1',
    created: 0,
    hasaudio: false,
    hascaption: false,
    flags: '',
    tags: [],
    title: 'Sample GIF',
    content_description: 'Sample GIF',
    itemurl: url,
    url,
    media_formats: {gif: m, tinygif: m, preview: m, ...extra},
  }
}

function makeKlipy(overrides?: Partial<Gif['media_formats']>): Gif {
  const dims: [number, number] = [300, 200]
  return makeGif(`${KLIPY}/gifSlug.gif`, dims, {
    mp4: {url: `${KLIPY}/mp4Slug.mp4`, dims, duration: 2, size: 500},
    webm: {url: `${KLIPY}/webmSlug.webm`, dims, duration: 2, size: 500},
    ...overrides,
  })
}

function makeState(gif: Gif, alt = 'Cat dancing'): ComposerState {
  return {
    activePostIndex: 0,
    mutableNeedsFocusActive: false,
    isDirty: true,
    thread: {
      posts: [
        {
          id: 'post-1',
          richtext: new RichText({text: 'check this out'}),
          shortenedGraphemeLength: 14,
          labels: [],
          embed: {
            quote: undefined,
            link: undefined,
            media: {type: 'gif', gif, alt},
          },
        },
      ],
      postgate: {
        $type: 'app.bsky.feed.postgate',
        createdAt: '2026-01-01T00:00:00.000Z',
        post: 'at://did:plc:test/app.bsky.feed.post/1',
        embeddingRules: [],
      },
      threadgate: [{type: 'everybody'}],
    },
  }
}

function makeDraft(uri: `${string}:${string}`): app.bsky.draft.defs.Draft {
  return {
    $type: 'app.bsky.draft.defs#draft',
    posts: [
      {
        $type: 'app.bsky.draft.defs#draftPost',
        text: 'draft',
        embedExternals: [
          {$type: 'app.bsky.draft.defs#draftEmbedExternal', uri},
        ],
      },
    ],
  }
}

async function restoreGif(draft: app.bsky.draft.defs.Draft) {
  const {posts} = await draftToComposerPosts(draft, new Map())
  const media = posts[0].embed.media
  if (media?.type !== 'gif') throw new Error('Expected gif media')
  return {posts, media}
}

describe('drafts GIF serialization and restoration', () => {
  beforeEach(() => {
    env.IS_WEB = true
    env.IS_WEB_SAFARI = false
    jest.clearAllMocks()
  })

  it('preserves Klipy video slugs across save, restore, web playback, and resave', async () => {
    const state = makeState(makeKlipy(), 'Cat dancing')
    const {draft} = await composerStateToDraft(clients, state)

    const savedUri = draft.posts[0].embedExternals![0].uri
    const saved = new URL(savedUri)
    expect(saved.searchParams.get('ww')).toBe('300')
    expect(saved.searchParams.get('hh')).toBe('200')
    expect(saved.searchParams.get('alt')).toBe('Cat dancing')
    expect(saved.searchParams.get('mp4')).toBe('mp4Slug')
    expect(saved.searchParams.get('webm')).toBe('webmSlug')

    const {posts, media} = await restoreGif(draft)
    expect(media.alt).toBe('Cat dancing')
    expect(media.gif.url).toBe(`${KLIPY}/gifSlug.gif`)
    expect(media.gif.media_formats.mp4?.url).toBe(`${KLIPY}/mp4Slug.mp4`)
    expect(media.gif.media_formats.webm?.url).toBe(`${KLIPY}/webmSlug.webm`)

    const resolved = await resolveGif(media.gif)
    expect(parseKlipyGif(new URL(resolved.uri))).toEqual({
      success: true,
      playerUri: 'https://k.gifs.bsky.app/ii/abc123/73/ac/mp4Slug.mp4',
      playerSources: [
        {
          src: 'https://k.gifs.bsky.app/ii/abc123/73/ac/webmSlug.webm',
          type: 'video/webm',
        },
        {
          src: 'https://k.gifs.bsky.app/ii/abc123/73/ac/mp4Slug.mp4',
          type: 'video/mp4',
        },
      ],
      dimensions: {width: 300, height: 200},
    })

    const resaved = await composerStateToDraft(clients, {
      ...state,
      thread: {...state.thread, posts},
    })
    expect(resaved.draft.posts[0].embedExternals?.[0]?.uri).toBe(savedUri)
  })

  it('handles Klipy GIFs with a single video format slug', async () => {
    const {draft} = await composerStateToDraft(
      clients,
      makeState(makeKlipy({webm: undefined}), ''),
    )
    const saved = new URL(draft.posts[0].embedExternals![0].uri)
    expect(saved.searchParams.get('mp4')).toBe('mp4Slug')
    expect(saved.searchParams.has('webm')).toBe(false)

    const {media} = await restoreGif(draft)
    expect(media.gif.media_formats.mp4?.url).toBe(`${KLIPY}/mp4Slug.mp4`)
    expect(media.gif.media_formats.webm).toBeUndefined()

    const resolved = await resolveGif(media.gif)
    expect(parseKlipyGif(new URL(resolved.uri))).toMatchObject({
      success: true,
      playerUri: 'https://k.gifs.bsky.app/ii/abc123/73/ac/mp4Slug.mp4',
    })
  })

  it('restores legacy Klipy drafts and ignores malformed slug params', async () => {
    const legacy = await restoreGif(
      makeDraft(`${KLIPY}/gifSlug.gif?ww=300&hh=200&alt=Legacy`),
    )
    expect(legacy.media.gif.url).toBe(`${KLIPY}/gifSlug.gif`)
    expect(legacy.media.gif.media_formats.mp4).toBeUndefined()
    expect(legacy.media.gif.media_formats.webm).toBeUndefined()

    const bad = await restoreGif(
      makeDraft(`${KLIPY}/gifSlug.gif?ww=300&hh=200&mp4=../evil&webm=a/b`),
    )
    expect(bad.media.gif.media_formats.mp4).toBeUndefined()
    expect(bad.media.gif.media_formats.webm).toBeUndefined()
  })

  it('keeps Tenor GIFs free of Klipy video params and strips params in summaries', async () => {
    const tenor = makeGif(
      'https://media.tenor.com/abc123AAAAC/wave.gif',
      [240, 180],
    )
    const {draft: tenorDraft} = await composerStateToDraft(
      clients,
      makeState(tenor, 'Wave'),
    )
    const savedTenor = new URL(tenorDraft.posts[0].embedExternals![0].uri)
    expect(savedTenor.searchParams.has('mp4')).toBe(false)
    expect(savedTenor.searchParams.has('webm')).toBe(false)

    const restoredTenor = await restoreGif(tenorDraft)
    expect(restoredTenor.media.gif.media_formats.mp4).toBeUndefined()
    expect(restoredTenor.media.gif.media_formats.webm).toBeUndefined()

    const {draft: klipyDraft} = await composerStateToDraft(
      clients,
      makeState(makeKlipy(), 'Cat dancing'),
    )
    const summary = draftViewToSummary({
      view: {
        $type: 'app.bsky.draft.defs#draftView',
        id: 'draft-1',
        draft: klipyDraft,
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      analytics,
    })
    expect(summary.posts[0].gif).toEqual({
      url: `${KLIPY}/gifSlug.gif`,
      width: 300,
      height: 200,
      alt: 'Cat dancing',
    })
  })
})

describe('getFileSlug', () => {
  it('extracts filename stems and ignores query strings or invalid paths', () => {
    expect(getFileSlug(`${KLIPY}/slugMp4.mp4`)).toBe('slugMp4')
    expect(getFileSlug(`${KLIPY}/slugWebm.webm?token=123#frag`)).toBe(
      'slugWebm',
    )
    expect(getFileSlug(`${KLIPY}/`)).toBeUndefined()
    expect(getFileSlug(`${KLIPY}/.mp4`)).toBeUndefined()
    expect(getFileSlug(`${KLIPY}/noext`)).toBeUndefined()
    expect(getFileSlug(undefined)).toBeUndefined()
  })
})
