import {describe, expect, jest, test} from '@jest/globals'

/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')

import {draftToInitialState} from '#/features/composer/adapters'
import {serializeDraft} from '#/features/composer/drafts/serializeDraft'
import {buildThreadState} from '#/features/composer/store/initialState'
import {type ThreadStoreInitialState} from '#/features/composer/store/types'
import {type Gif} from '#/features/gifPicker/types'

const QUOTE_URI = 'at://did:plc:quoted/app.bsky.feed.post/abc'
const QUOTE_URL = 'https://bsky.app/profile/did:plc:quoted/post/abc'
const UNRESOLVED_QUOTE_URL = 'https://bsky.app/profile/did:plc:other/post/xyz'
const SHORT_LINK = 'https://go.bsky.app/abc123'
const GIF_URL = 'https://media.tenor.com/abc/wave.gif'
const gif = {
  media_formats: {gif: {url: GIF_URL, dims: [320, 240], duration: 0, size: 0}},
} as unknown as Gif

function stateOf(
  input: ThreadStoreInitialState,
  {defaultLanguages = ['en']}: {defaultLanguages?: string[]} = {},
) {
  let id = 0
  return buildThreadState({
    input,
    createId: () => `id-${++id}`,
    defaultLanguages,
  })
}

function serialize(
  input: ThreadStoreInitialState,
  options: Partial<Parameters<typeof serializeDraft>[0]> = {},
) {
  let ref = 0
  return serializeDraft({
    state: stateOf(input),
    defaultLanguages: ['en'],
    deviceId: 'device-1',
    deviceName: 'Test device',
    storedRefs: new Set(),
    videoFiles: new Map(),
    createId: () => `new-${++ref}`,
    ...options,
  })
}

describe('serializeDraft', () => {
  test('round-trips a thread through draftToInitialState', async () => {
    const state = stateOf({
      threadgateAllowRules: [],
      postgateEmbeddingRules: [{$type: 'app.bsky.feed.postgate#disableRule'}],
      posts: [
        {
          text: 'first',
          langs: ['ja'],
          labels: ['sexual'],
          topic: 'Cats',
          tags: ['dropped'],
          attachments: {
            record: {
              kind: 'post',
              record: {uri: QUOTE_URI, cid: 'bafyreiexample'},
            },
            media: {
              kind: 'images',
              items: [
                {
                  uri: 'file:///drafts/stored.jpg',
                  altText: 'stored',
                  localRefPath: 'image:stored',
                },
                {uri: 'file:///picked.jpg', altText: ''},
              ],
            },
          },
        },
        {
          text: 'second',
          langs: ['de'],
          attachments: {
            media: {
              kind: 'video',
              item: {
                uri: 'file:///source.mov',
                mimeType: 'video/quicktime',
                altText: 'clip',
                captions: [{lang: 'en', content: 'WEBVTT\n'}],
              },
            },
          },
        },
        {
          text: 'third',
          attachments: {
            media: {kind: 'gif', item: {gif, altText: 'wave'}},
          },
        },
        {
          text: 'fourth',
          attachments: {
            media: {
              kind: 'external',
              uri: 'https://example.com/',
              title: 'Example',
              description: '',
              thumb: undefined,
            },
          },
        },
        {
          text: 'fifth',
          attachments: {record: {kind: 'link', uri: UNRESOLVED_QUOTE_URL}},
        },
        {text: 'sixth', pendingLinkUri: SHORT_LINK},
      ],
    })
    const video = Object.values(state.posts)[1].attachments.media
    if (video?.state !== 'resolved' || video.kind !== 'video') {
      throw new Error('expected a video')
    }
    const result = serialize(
      {},
      {
        state,
        storedRefs: new Set(['image:stored']),
        videoFiles: new Map([
          [video.item.id, {uri: 'file:///encoded.mp4', mimeType: 'video/mp4'}],
        ]),
      },
    )
    if (!result.ok) throw new Error(result.error.code)
    const {draft, copies, refs} = result.value

    /* Only new bytes are copied: the stored image is reused. */
    expect(copies).toEqual([
      {localRefPath: 'image:new-1', sourceUri: 'file:///picked.jpg'},
      {
        localRefPath: 'video:video/mp4:new-2.mp4',
        sourceUri: 'file:///encoded.mp4',
      },
    ])
    expect(refs).toEqual([
      'image:stored',
      'image:new-1',
      'video:video/mp4:new-2.mp4',
    ])
    /* The first post's languages stand in for the thread. */
    expect(draft.langs).toEqual(['ja'])
    expect(draft.posts[0]).not.toHaveProperty('tags')

    const restored = await draftToInitialState({
      draftId: 'draft-1',
      draft,
      loadedMedia: new Map(refs.map(ref => [ref, `file:///loaded/${ref}`])),
    })
    expect(restored).toMatchObject({
      draftId: 'draft-1',
      threadgateAllowRules: [],
      postgateEmbeddingRules: [{$type: 'app.bsky.feed.postgate#disableRule'}],
    })
    const posts = restored.posts!
    expect(posts.map(post => post.text)).toEqual([
      'first',
      'second',
      'third',
      'fourth',
      'fifth',
      'sixth',
    ])
    expect(posts[0]).toMatchObject({
      langs: ['ja'],
      labels: ['sexual'],
      topic: 'Cats',
      attachments: {
        record: {kind: 'link', uri: QUOTE_URL},
        media: {
          kind: 'images',
          items: [
            {
              uri: 'file:///loaded/image:stored',
              altText: 'stored',
              localRefPath: 'image:stored',
            },
            {uri: 'file:///loaded/image:new-1', localRefPath: 'image:new-1'},
          ],
        },
      },
    })
    expect(posts[1].attachments?.media).toMatchObject({
      kind: 'video',
      item: {
        uri: 'file:///loaded/video:video/mp4:new-2.mp4',
        mimeType: 'video/mp4',
        altText: 'clip',
        captions: [{lang: 'en', content: 'WEBVTT\n'}],
      },
    })
    expect(posts[2].attachments?.media).toMatchObject({
      kind: 'gif',
      item: {altText: 'wave', gif: {url: GIF_URL}},
    })
    expect(posts[3].attachments?.media).toEqual({
      kind: 'link',
      uri: 'https://example.com/',
    })
    expect(posts[4].attachments?.record).toEqual({
      kind: 'link',
      uri: UNRESOLVED_QUOTE_URL,
    })
    expect(posts[5].pendingLinkUri).toBe(SHORT_LINK)
  })

  test('saves a video without a kept output from its source', () => {
    const result = serialize({
      posts: [
        {
          attachments: {
            media: {
              kind: 'video',
              item: {uri: 'file:///source.mov', mimeType: 'video/quicktime'},
            },
          },
        },
        /* Saved before preparation recorded a MIME type. */
        {
          attachments: {
            media: {kind: 'video', item: {uri: 'file:///picked.gif'}},
          },
        },
      ],
    })
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.copies).toEqual([
      {
        localRefPath: 'video:video/quicktime:new-1.mov',
        sourceUri: 'file:///source.mov',
      },
      {
        localRefPath: 'video:image/gif:new-2.gif',
        sourceUri: 'file:///picked.gif',
      },
    ])
  })

  test('falls back to the default languages when no post has any', () => {
    const result = serialize(
      {},
      {
        state: stateOf(
          {posts: [{text: 'a'}, {text: 'b'}]},
          {defaultLanguages: []},
        ),
        defaultLanguages: ['fr'],
      },
    )
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.draft.langs).toEqual(['fr'])
  })

  test('drops an unresolved quote and a pending short link when a GIF needs the one URL', () => {
    const result = serialize({
      posts: [
        {
          pendingLinkUri: SHORT_LINK,
          attachments: {
            record: {kind: 'link', uri: UNRESOLVED_QUOTE_URL},
            media: {kind: 'gif', item: {gif, altText: ''}},
          },
        },
      ],
    })
    if (!result.ok) throw new Error(result.error.code)
    expect(result.value.draft.posts[0].embedExternals).toEqual([
      expect.objectContaining({uri: `${GIF_URL}?ww=320&hh=240`}),
    ])
  })

  test('rejects what a draft cannot hold, before storing anything', () => {
    expect(
      serialize({
        replyTo: {
          uri: 'at://did:plc:parent/app.bsky.feed.post/1',
          cid: 'bafyreiexample',
          text: '',
          langs: [],
          author: {did: 'did:plc:parent', handle: 'parent.test'},
        },
      }),
    ).toEqual({ok: false, error: {code: 'reply-not-supported'}})

    expect(
      serialize({posts: Array.from({length: 101}, () => ({text: 'a'}))}),
    ).toEqual({ok: false, error: {code: 'too-many-posts'}})

    expect(
      serialize({posts: [{text: 'ok'}, {text: 'a'.repeat(1001)}]}),
    ).toEqual({
      ok: false,
      error: {code: 'text-too-long', postId: 'id-2', postIndex: 1},
    })
  })
})
