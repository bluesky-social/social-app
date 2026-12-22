import {afterEach, describe, expect, jest, test} from '@jest/globals'

import {
  EmbeddingDisabledError,
  type ResolvedLink,
  resolveLink,
} from '#/lib/api/resolve'
import {getImageDim} from '#/lib/media/manip'
import {isBskyPostUrl} from '#/lib/strings/url-helpers'
import {type ComposerOpts} from '#/state/shell/composer'
import {getVideoMetadata} from '#/view/com/composer/videos/metadata'
import {
  createTestStore,
  deferred,
  flush,
  manualUploadWorkers,
} from '#/features/composer/__tests__/testUtils'
import {
  ComposerAdapterError,
  composerOptsToInitialState,
  draftToInitialState,
} from '#/features/composer/adapters'
import {type ComposerOnError} from '#/features/composer/errorReporting'
import {type app, type com} from '#/lexicons'

jest.mock('#/lib/media/manip', () => ({
  getImageDim: jest.fn(),
}))
jest.mock('#/view/com/composer/videos/metadata', () => ({
  getVideoMetadata: jest.fn(),
}))
jest.mock('#/lib/api/resolve')

const postRef = {
  uri: 'at://did:plc:example/app.bsky.feed.post/abc',
  cid: 'bafyreiexample',
}
const profile = {
  did: 'did:plc:author',
  handle: 'author.test',
  displayName: 'Author',
  avatar: 'https://example.com/avatar.jpg',
} as app.bsky.actor.defs.ProfileViewBasic

function draftPost(
  input: Partial<app.bsky.draft.defs.DraftPost> = {},
): app.bsky.draft.defs.DraftPost {
  return {text: 'draft text', ...input}
}

function imageRef(path: string, alt = '') {
  return {
    $type: 'app.bsky.draft.defs#draftEmbedImage' as const,
    localRef: {
      $type: 'app.bsky.draft.defs#draftEmbedLocalRef' as const,
      path,
    },
    alt,
  }
}

afterEach(() => {
  jest.clearAllMocks()
  /* clearAllMocks keeps implementations; don't leak a resolver into later tests. */
  jest.mocked(resolveLink).mockReset()
})

describe('initialization reporting', () => {
  test('adapter validation remains a typed rejection even if the callback throws', async () => {
    const onError = jest.fn<ComposerOnError>(() => {
      throw new Error('listener')
    })
    await expect(
      composerOptsToInitialState({
        composerOpts: {
          imageUris: Array.from({length: 11}, () => ({
            uri: 'file:///private',
            width: 10,
            height: 10,
          })),
        },
        onError,
      }),
    ).rejects.toMatchObject({code: 'oversized-images'})
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toEqual({
      source: 'initialization',
      code: 'oversized-images',
      kind: 'validation',
      recovery: 'edit',
    })
  })

  test('draft structural failure is a reported validation rejection', async () => {
    const onError = jest.fn<ComposerOnError>()
    const error: unknown = await draftToInitialState({
      draftId: 'draft',
      draft: {
        posts: [
          draftPost({
            embedImages: [imageRef('image:one')],
            embedVideos: [{localRef: {path: 'video:video/mp4:one.mp4'}}],
          }),
        ],
      },
      loadedMedia: new Map(),
      onError,
    }).catch((value: unknown) => value)
    if (!(error instanceof ComposerAdapterError))
      throw new Error('expected adapter error')
    expect(error.code).toBe('conflicting-attachments')
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0]).toEqual({
      source: 'initialization',
      code: 'conflicting-attachments',
      kind: 'validation',
      recovery: 'edit',
    })
  })

  test('unexpected initialization rejection remains identical with or without reporting', async () => {
    const cause = new Error('private diagnostic')
    const opts = {
      get text(): string {
        throw cause
      },
    }
    const onError = jest.fn<ComposerOnError>()
    await expect(composerOptsToInitialState({composerOpts: opts})).rejects.toBe(
      cause,
    )
    await expect(
      composerOptsToInitialState({composerOpts: opts, onError}),
    ).rejects.toBe(cause)
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(
      {
        source: 'initialization',
        code: 'initial-state-failed',
        kind: 'unexpected',
        recovery: 'none',
      },
      cause,
    )
  })
})

describe('composerOptsToInitialState', () => {
  test('preserves text, explicit attachments, and a serializable reply preview', async () => {
    const moderation = {reason: 'hidden'}
    const quote = {
      ...postRef,
      author: profile,
      text: 'quoted',
    } as unknown as app.bsky.feed.defs.PostView
    const opts = {
      text: '  hello 👩🏽‍🍳  ',
      quote,
      imageUris: [
        {uri: 'file:///one.jpg', width: 100, height: 80, altText: 'one'},
      ],
      replyTo: {
        ...postRef,
        text: 'parent',
        langs: ['en'],
        author: profile,
        embed: {record: {moderation, uri: 'at://record'}},
        moderation,
      },
    } as unknown as ComposerOpts

    const initial = await composerOptsToInitialState({composerOpts: opts})
    const post = initial.posts?.[0]

    expect(post?.text).toBe(opts.text)
    expect(post?.attachments?.record).toEqual({
      kind: 'post',
      record: postRef,
      view: quote,
    })
    expect(post?.attachments?.media).toEqual({
      kind: 'images',
      items: [
        {
          uri: 'file:///one.jpg',
          width: 100,
          height: 80,
          altText: 'one',
        },
      ],
    })
    expect(initial.replyTo).toMatchObject({
      uri: postRef.uri,
      cid: postRef.cid,
      text: 'parent',
      langs: ['en'],
      author: profile,
    })
    expect(initial.replyTo).not.toHaveProperty('moderation')
    expect(initial.replyTo?.embed).not.toHaveProperty('record.moderation')
  })

  test('uses the existing mention precedence and classifies links by attachment slot', async () => {
    const mentioned = await composerOptsToInitialState({
      composerOpts: {mention: 'alice.test'},
    })
    expect(mentioned.posts?.[0].text).toBe('@alice.test ')

    const cases = [
      ['https://bsky.app/profile/alice.test/post/3jz', 'record'],
      ['https://bsky.app/profile/alice.test/feed/custom', 'record'],
      ['https://bsky.app/profile/alice.test/lists/3jz', 'record'],
      ['https://bsky.app/starter-pack/alice.test/3jz', 'record'],
      ['https://example.com/article', 'media'],
      ['https://bsky.app/chat/abc1234', 'media'],
    ] as const

    for (const [uri, slot] of cases) {
      const initial = await composerOptsToInitialState({
        composerOpts: {text: `x ${uri}`},
      })
      expect(initial.posts?.[0].attachments?.[slot]).toEqual({
        kind: 'link',
        uri,
      })
    }
  })

  test('explicit media suppresses a detected external card while quote wins over a detected post', async () => {
    const initial = await composerOptsToInitialState({
      composerOpts: {
        text: 'https://bsky.app/profile/alice.test/post/detected https://example.com',
        quote: {
          ...postRef,
          author: profile,
          text: 'quote',
        } as unknown as app.bsky.feed.defs.PostView,
        imageUris: [{uri: 'file:///image.jpg', width: 1, height: 1}],
      },
    })
    expect(initial.posts?.[0].attachments).toMatchObject({
      record: {kind: 'post', record: postRef},
      media: {kind: 'images'},
    })
  })

  test('routes a short link in the text to the pending link, even beside explicit media', async () => {
    const shortUrl = 'https://go.bsky.app/abc123'
    const textOnly = await composerOptsToInitialState({
      composerOpts: {text: `x ${shortUrl}`},
    })
    expect(textOnly.posts?.[0]).toMatchObject({
      attachments: {record: undefined, media: undefined},
      pendingLinkUri: shortUrl,
    })

    const withMedia = await composerOptsToInitialState({
      composerOpts: {
        text: `https://example.com ${shortUrl}`,
        imageUris: [{uri: 'file:///image.jpg', width: 1, height: 1}],
      },
    })
    expect(withMedia.posts?.[0]).toMatchObject({
      attachments: {media: {kind: 'images'}},
      pendingLinkUri: shortUrl,
    })

    /* Without explicit media, only one card URL is suggested, as before. */
    const firstCardWins = await composerOptsToInitialState({
      composerOpts: {text: `https://example.com ${shortUrl}`},
    })
    expect(firstCardWins.posts?.[0].attachments?.media).toEqual({
      kind: 'link',
      uri: 'https://example.com',
    })
    expect(firstCardWins.posts?.[0].pendingLinkUri).toBeUndefined()

    /* With both slots filled nothing could land: no pending link. */
    const bothFilled = await composerOptsToInitialState({
      composerOpts: {
        text: `x ${shortUrl}`,
        quote: {
          ...postRef,
          author: profile,
        } as unknown as app.bsky.feed.defs.PostView,
        imageUris: [{uri: 'file:///image.jpg', width: 1, height: 1}],
      },
    })
    expect(bothFilled.posts?.[0].pendingLinkUri).toBeUndefined()
  })

  test('rejects conflicting and oversized explicit media', async () => {
    await expect(
      composerOptsToInitialState({
        composerOpts: {
          imageUris: [{uri: 'file:///image.jpg', width: 1, height: 1}],
          videoUri: {uri: 'file:///video.mp4', width: 1, height: 1},
        },
      }),
    ).rejects.toMatchObject({
      code: 'conflicting-explicit-media',
    })
    await expect(
      composerOptsToInitialState({
        composerOpts: {
          imageUris: Array.from({length: 11}, (_, i) => ({
            uri: `file:///image-${i}.jpg`,
            width: 1,
            height: 1,
          })),
        },
      }),
    ).rejects.toMatchObject({
      code: 'oversized-images',
    })
  })

  test('quoteUri becomes an unresolved quote, below quote and above a detected post', async () => {
    const quoteUri = 'at://did:plc:example/app.bsky.feed.post/intent'
    const quoteUrl = 'https://bsky.app/profile/did:plc:example/post/intent'
    const alone = await composerOptsToInitialState({composerOpts: {quoteUri}})
    expect(alone.posts?.[0].attachments?.record).toEqual({
      kind: 'link',
      uri: quoteUrl,
    })

    const withQuote = await composerOptsToInitialState({
      composerOpts: {
        quoteUri,
        quote: {
          ...postRef,
          author: profile,
        } as unknown as app.bsky.feed.defs.PostView,
      },
    })
    expect(withQuote.posts?.[0].attachments?.record).toMatchObject({
      kind: 'post',
      record: postRef,
    })

    const withDetected = await composerOptsToInitialState({
      composerOpts: {
        quoteUri,
        text: 'look https://bsky.app/profile/alice.test/post/detected',
        imageUris: [{uri: 'file:///image.jpg', width: 1, height: 1}],
      },
    })
    expect(withDetected.posts?.[0].attachments).toMatchObject({
      record: {kind: 'link', uri: quoteUrl},
      media: {kind: 'images'},
    })
    expect(withDetected.posts?.[0].text).toBe(
      'look https://bsky.app/profile/alice.test/post/detected',
    )

    /* Like the existing composer, an unconvertible URI drops the quote. */
    const invalid = await composerOptsToInitialState({
      composerOpts: {
        quoteUri: 'not an at-uri',
        text: 'look https://bsky.app/profile/alice.test/post/detected',
      },
    })
    expect(invalid.posts?.[0].attachments?.record).toEqual({
      kind: 'link',
      uri: 'https://bsky.app/profile/alice.test/post/detected',
    })

    /* Only a post AT-URI with a record key converts. */
    for (const malformed of [
      'at://did:plc:example',
      'at://did:plc:example/app.bsky.feed.post',
      'at://did:plc:example/app.bsky.graph.list/123',
    ]) {
      const dropped = await composerOptsToInitialState({
        composerOpts: {quoteUri: malformed},
      })
      expect(dropped.posts?.[0].attachments?.record).toBeUndefined()
    }
  })

  test('a quoteUri wins over a short link in the text that resolves to a record first', async () => {
    const shortUrl = 'https://go.bsky.app/abc123'
    const quote = deferred<ResolvedLink>()
    jest.mocked(resolveLink).mockImplementation((_resolvers, uri) =>
      uri === shortUrl
        ? Promise.resolve({
            type: 'record',
            kind: 'starter-pack',
            record: {uri: 'at://did:plc:sp/app.bsky.graph.starterpack/1'},
          } as unknown as ResolvedLink)
        : quote.promise,
    )
    const store = createTestStore({
      initialState: await composerOptsToInitialState({
        composerOpts: {quoteUri: postRef.uri, text: `look ${shortUrl}`},
      }),
      __createId: () => 'post-id',
    })
    await flush()
    expect(store.getState().posts['post-id'].pendingLinkUri).toBeUndefined()
    expect(store.getState().posts['post-id'].attachments.record).toMatchObject({
      state: 'pending',
    })

    quote.resolve({
      type: 'record',
      kind: 'post',
      record: postRef,
      view: {...postRef, author: profile} as app.bsky.feed.defs.PostView,
    } as ResolvedLink)
    await flush()
    expect(store.getState().posts['post-id'].attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'post',
      record: postRef,
    })
    store.destroy()
  })

  test('a quoteUri resolves through the link resolver into the quote slot', async () => {
    /* The real resolver understands bsky.app post URLs, never AT-URIs. */
    jest.mocked(resolveLink).mockImplementationOnce((_resolvers, uri) =>
      isBskyPostUrl(uri)
        ? Promise.resolve({
            type: 'record',
            kind: 'post',
            record: postRef,
            view: {...postRef, author: profile} as app.bsky.feed.defs.PostView,
          } as ResolvedLink)
        : Promise.reject(new Error(`unsupported URI: ${uri}`)),
    )
    const store = createTestStore({
      initialState: await composerOptsToInitialState({
        composerOpts: {quoteUri: postRef.uri},
      }),
      __createId: () => 'post-id',
    })
    await flush()

    expect(store.getState().posts['post-id'].attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'post',
      record: postRef,
    })
    store.destroy()
  })

  test('rejects an edit intent so it never becomes a new post', async () => {
    const onError = jest.fn<ComposerOnError>()
    await expect(
      composerOptsToInitialState({
        composerOpts: {
          text: 'ignored',
          editPost: {
            ...postRef,
            author: profile,
          } as unknown as app.bsky.feed.defs.PostView,
        },
        onError,
      }),
    ).rejects.toMatchObject({code: 'unsupported-edit'})
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({
        source: 'initialization',
        code: 'unsupported-edit',
      }),
      expect.any(ComposerAdapterError),
    )
  })

  test('passes an intent video through for the worker to prepare, without probing', async () => {
    const initial = await composerOptsToInitialState({
      composerOpts: {
        videoUri: {uri: 'file:///video.mp4', width: 320, height: 240},
      },
    })
    expect(initial.posts?.[0].attachments?.media).toEqual({
      kind: 'video',
      item: {
        uri: 'file:///video.mp4',
        width: 320,
        height: 240,
      },
    })
    expect(getVideoMetadata).not.toHaveBeenCalled()
  })

  test('normalizes gate values without cloning and leaves ownership to the store', async () => {
    const defaults = await composerOptsToInitialState({
      composerOpts: {text: 'new'},
    })
    expect(defaults.threadgateAllowRules).toBeUndefined()
    expect(defaults.postgateEmbeddingRules).toEqual([])

    const futureThreadgateRule = {
      $type: 'app.bsky.feed.threadgate#futureRule',
      nested: {enabled: true},
    }
    const futurePostgateRule = {
      $type: 'app.bsky.feed.postgate#futureRule',
      nested: {enabled: true},
    }
    const settings = {
      threadgateAllowRules: [
        {$type: 'app.bsky.feed.threadgate#mentionRule'},
        {$type: 'app.bsky.feed.threadgate#listRule', list: 'at://list'},
        futureThreadgateRule,
      ],
      postgateEmbeddingRules: [
        {$type: 'app.bsky.feed.postgate#disableRule'},
        futurePostgateRule,
      ],
    } as unknown as app.bsky.actor.defs.PostInteractionSettingsPref
    const beforeAdapter = JSON.stringify(settings)
    const initial = await composerOptsToInitialState({
      composerOpts: {text: 'restricted'},
      postInteractionSettings: settings,
    })

    expect(JSON.stringify(settings)).toBe(beforeAdapter)
    expect(initial.threadgateAllowRules).toBe(settings.threadgateAllowRules)
    expect(initial.postgateEmbeddingRules).toBe(settings.postgateEmbeddingRules)

    const store = createTestStore({
      initialState: initial,
      __createId: () => 'post-id',
    })
    expect(store.getState().threadgateAllowRules).not.toBe(
      settings.threadgateAllowRules,
    )
    expect(store.getState().postgateEmbeddingRules).not.toBe(
      settings.postgateEmbeddingRules,
    )
    expect(store.getState().threadgateAllowRules?.[2]).not.toBe(
      futureThreadgateRule,
    )
    expect(store.getState().postgateEmbeddingRules[1]).not.toBe(
      futurePostgateRule,
    )

    settings.threadgateAllowRules!.push({
      $type: 'app.bsky.feed.threadgate#followerRule',
    })
    futureThreadgateRule.nested.enabled = false
    futurePostgateRule.nested.enabled = false
    expect(store.getState().threadgateAllowRules).toHaveLength(3)
    expect(
      (
        store.getState().threadgateAllowRules?.[2] as unknown as {
          nested: {enabled: boolean}
        }
      ).nested.enabled,
    ).toBe(true)
    expect(
      (
        store.getState().postgateEmbeddingRules[1] as unknown as {
          nested: {enabled: boolean}
        }
      ).nested.enabled,
    ).toBe(true)
    store.destroy()
  })
})

describe('draftToInitialState', () => {
  test('restores thread-wide gate settings across posts and uses protocol defaults when absent', async () => {
    const absent = await draftToInitialState({
      draftId: 'draft-defaults',
      draft: {posts: [draftPost(), draftPost({text: 'second'})]},
      loadedMedia: new Map(),
    })
    expect(absent.threadgateAllowRules).toBeUndefined()
    expect(absent.postgateEmbeddingRules).toEqual([])

    const draftThreadgateRule = {
      $type: 'app.bsky.feed.threadgate#futureRule',
      nested: {enabled: true},
    }
    const draftPostgateRule = {
      $type: 'app.bsky.feed.postgate#futureRule',
      nested: {enabled: true},
    }
    const draft: app.bsky.draft.defs.Draft = {
      posts: [draftPost({text: 'first'}), draftPost({text: 'second'})],
      threadgateAllow: [draftThreadgateRule] as never,
      postgateEmbeddingRules: [draftPostgateRule] as never,
    }
    const initial = await draftToInitialState({
      draftId: 'draft-gates',
      draft,
      loadedMedia: new Map(),
    })
    expect(initial.threadgateAllowRules).toBe(draft.threadgateAllow)
    expect(initial.postgateEmbeddingRules).toBe(draft.postgateEmbeddingRules)
    expect(initial.posts).toHaveLength(2)

    const store = createTestStore({
      initialState: initial,
      __createId: () => 'draft-post-id',
    })
    draft.threadgateAllow!.push({
      $type: 'app.bsky.feed.threadgate#mentionRule',
    } as never)
    draftThreadgateRule.nested.enabled = false
    draftPostgateRule.nested.enabled = false
    expect(store.getState().threadgateAllowRules).toHaveLength(1)
    expect(
      (
        store.getState().threadgateAllowRules?.[0] as unknown as {
          nested: {enabled: boolean}
        }
      ).nested.enabled,
    ).toBe(true)
    expect(
      (
        store.getState().postgateEmbeddingRules[0] as unknown as {
          nested: {enabled: boolean}
        }
      ).nested.enabled,
    ).toBe(true)
    store.destroy()
  })

  test('restores post order, languages, labels, local images, records, and captions', async () => {
    const draft: app.bsky.draft.defs.Draft = {
      langs: ['en', 'de'],
      posts: [
        draftPost({
          text: 'first',
          labels: {
            $type: 'com.atproto.label.defs#selfLabels',
            values: [{val: 'sexual'}],
          },
          embedImages: [imageRef('image:one', 'one')],
          embedRecords: [
            {
              record: postRef as unknown as com.atproto.repo.strongRef.Main,
            },
          ],
        }),
        draftPost({
          text: 'second',
          embedGallery: {items: [imageRef('image:two', 'two')]},
          embedVideos: [
            {
              localRef: {path: 'video:video/mp4:one'},
              alt: 'video',
              captions: [{lang: 'en', content: 'WEBVTT'}],
            },
          ],
        }),
      ],
    }

    await expect(
      draftToInitialState({
        draftId: 'draft-1',
        draft,
        loadedMedia: new Map([
          ['image:one', 'file:///one.jpg'],
          ['image:two', 'file:///two.jpg'],
          ['video:video/mp4:one', 'file:///one.mp4'],
        ]),
      }),
    ).rejects.toMatchObject({
      code: 'conflicting-attachments',
    })

    draft.posts[1].embedVideos = undefined
    const initial = await draftToInitialState({
      draftId: 'draft-1',
      draft,
      loadedMedia: new Map([
        ['image:one', 'file:///one.jpg'],
        ['image:two', 'file:///two.jpg'],
      ]),
    })
    expect(initial).toMatchObject({draftId: 'draft-1', isDirty: false})
    expect(initial.posts?.map(post => post.text)).toEqual(['first', 'second'])
    expect(initial.posts?.map(post => post.langs)).toEqual([
      ['en', 'de'],
      ['en', 'de'],
    ])
    expect(initial.posts?.[0].labels).toEqual(['sexual'])
    expect(initial.posts?.[0].attachments?.record).toEqual({
      kind: 'link',
      uri: 'https://bsky.app/profile/did:plc:example/post/abc',
    })
    expect(initial.posts?.[0].attachments?.media).toMatchObject({
      kind: 'images',
      items: [
        {uri: 'file:///one.jpg', localRefPath: 'image:one', altText: 'one'},
      ],
    })
    expect(initial.posts?.[1].attachments?.media).toMatchObject({
      kind: 'images',
      items: [
        {uri: 'file:///two.jpg', localRefPath: 'image:two', altText: 'two'},
      ],
    })
    /* Drafts store no dimensions; the image worker reads them. */
    const media = initial.posts?.[0].attachments?.media
    expect(media?.kind === 'images' && media.items[0]).not.toHaveProperty(
      'width',
    )
    expect(getImageDim).not.toHaveBeenCalled()
  })

  test('preserves combined legacy/gallery order at the 10-image boundary', async () => {
    const refs = Array.from({length: 10}, (_, index) =>
      imageRef(`image:${index}`),
    )
    const initial = await draftToInitialState({
      draftId: 'draft-gallery',
      draft: {
        posts: [
          draftPost({
            embedImages: refs.slice(0, 4),
            embedGallery: {items: refs.slice(4)},
          }),
        ],
      },
      loadedMedia: new Map(
        refs.map((ref, index) => [
          ref.localRef.path,
          `file:///image-${index}.jpg`,
        ]),
      ),
    })
    expect(initial.posts?.[0].attachments?.media).toMatchObject({
      kind: 'images',
      items: refs.map((ref, index) => ({
        uri: `file:///image-${index}.jpg`,
        localRefPath: ref.localRef.path,
      })),
    })

    await expect(
      draftToInitialState({
        draftId: 'draft-overflow',
        draft: {
          posts: [
            draftPost({embedGallery: {items: [...refs, imageRef('image:10')]}}),
          ],
        },
        loadedMedia: new Map(
          [...refs, imageRef('image:10')].map((ref, index) => [
            ref.localRef.path,
            `file:///image-${index}.jpg`,
          ]),
        ),
      }),
    ).rejects.toMatchObject({code: 'oversized-images'})
  })

  test('restores video source, local-ref MIME type, and all captions without probing', async () => {
    const initial = await draftToInitialState({
      draftId: 'draft-video',
      draft: {
        posts: [
          draftPost({
            embedVideos: [
              {
                localRef: {path: 'video:video/webm:one'},
                alt: 'clip',
                captions: [
                  {lang: 'en', content: 'one'},
                  {lang: 'fr', content: 'two'},
                ],
              },
            ],
          }),
        ],
      },
      loadedMedia: new Map([['video:video/webm:one', 'file:///clip.webm']]),
    })
    /* Only the local ref's MIME type is known; the worker reads the rest. */
    expect(initial.posts?.[0].attachments?.media).toEqual({
      kind: 'video',
      item: {
        uri: 'file:///clip.webm',
        mimeType: 'video/webm',
        altText: 'clip',
        localRefPath: 'video:video/webm:one',
        captions: [
          {lang: 'en', content: 'one'},
          {lang: 'fr', content: 'two'},
        ],
      },
    })
    expect(getVideoMetadata).not.toHaveBeenCalled()
  })

  test('keeps the legacy local-ref MIME fallback and marks GIF files by type', async () => {
    const initial = await draftToInitialState({
      draftId: 'draft-video-types',
      draft: {
        posts: [
          draftPost({embedVideos: [{localRef: {path: 'video:legacy-id'}}]}),
          draftPost({
            embedVideos: [{localRef: {path: 'video:image/gif:one'}}],
          }),
        ],
      },
      loadedMedia: new Map([
        ['video:legacy-id', 'file:///legacy'],
        ['video:image/gif:one', 'file:///animated'],
      ]),
    })
    expect(
      initial.posts?.map(post => {
        const media = post.attachments?.media
        return media?.kind === 'video' ? media.item.mimeType : undefined
      }),
    ).toEqual(['video/mp4', 'image/gif'])
  })

  test('classifies draft external URLs and reconstructs provider GIFs', async () => {
    const gifUri =
      'https://static.klipy.com/ii/example.gif?ww=320&hh=240&alt=hello&mp4=clip'
    const initial = await draftToInitialState({
      draftId: 'draft-links',
      draft: {
        posts: [
          draftPost({
            embedExternals: [{uri: gifUri}],
          }),
        ],
      },
      loadedMedia: new Map(),
    })
    const media = initial.posts?.[0].attachments?.media
    expect(media?.kind).toBe('gif')
    if (media?.kind === 'gif') {
      expect(media.item.gif.media_formats.mp4?.url).toContain('clip.mp4')
      expect(media.item.gif.media_formats.gif.dims).toEqual([320, 240])
    }

    const record = await draftToInitialState({
      draftId: 'draft-record-url',
      draft: {
        posts: [
          draftPost({
            embedExternals: [
              {uri: 'https://bsky.app/profile/alice.test/feed/custom'},
            ],
          }),
        ],
      },
      loadedMedia: new Map(),
    })
    expect(record.posts?.[0].attachments?.record).toEqual({
      kind: 'link',
      uri: 'https://bsky.app/profile/alice.test/feed/custom',
    })
    expect(record.posts?.[0].attachments?.media).toBeUndefined()
  })

  test('restores a short link as the pending link alongside media, but not beside another card', async () => {
    const shortUrl = 'https://go.bsky.app/abc123'
    const initial = await draftToInitialState({
      draftId: 'draft-short-link',
      draft: {
        posts: [
          draftPost({
            embedImages: [imageRef('image-1')],
            embedExternals: [{uri: shortUrl}],
          }),
        ],
      },
      loadedMedia: new Map([['image-1', 'file:///image-1.jpg']]),
    })
    expect(initial.posts?.[0]).toMatchObject({
      attachments: {media: {kind: 'images'}},
      pendingLinkUri: shortUrl,
    })

    await expect(
      draftToInitialState({
        draftId: 'draft-two-cards',
        draft: {
          posts: [
            draftPost({
              embedExternals: [{uri: 'https://example.com'}, {uri: shortUrl}],
            }),
          ],
        },
        loadedMedia: new Map(),
      }),
    ).rejects.toMatchObject({code: 'conflicting-attachments'})

    /* With both slots filled nothing could land: no pending link. */
    const bothFilled = await draftToInitialState({
      draftId: 'draft-both-filled',
      draft: {
        posts: [
          draftPost({
            embedImages: [imageRef('image-1')],
            embedRecords: [
              {record: postRef as unknown as com.atproto.repo.strongRef.Main},
            ],
            embedExternals: [{uri: shortUrl}],
          }),
        ],
      },
      loadedMedia: new Map([['image-1', 'file:///image-1.jpg']]),
    })
    expect(bothFilled.posts?.[0].pendingLinkUri).toBeUndefined()
  })

  test('a draft record URL wins over a short link that resolves to a record first', async () => {
    const shortUrl = 'https://go.bsky.app/abc123'
    const feedUrl = 'https://bsky.app/profile/alice.test/feed/custom'
    const feed = deferred<ResolvedLink>()
    jest.mocked(resolveLink).mockImplementation((_resolvers, uri) =>
      uri === shortUrl
        ? Promise.resolve({
            type: 'record',
            kind: 'starter-pack',
            record: {uri: 'at://did:plc:sp/app.bsky.graph.starterpack/1'},
          } as unknown as ResolvedLink)
        : feed.promise,
    )
    const store = createTestStore({
      initialState: await draftToInitialState({
        draftId: 'draft-record-and-short-link',
        draft: {
          posts: [
            draftPost({embedExternals: [{uri: feedUrl}, {uri: shortUrl}]}),
          ],
        },
        loadedMedia: new Map(),
      }),
      __createId: () => 'post-id',
    })
    await flush()
    expect(store.getState().posts['post-id'].pendingLinkUri).toBeUndefined()
    expect(store.getState().posts['post-id'].attachments.record).toEqual({
      state: 'pending',
      uri: feedUrl,
    })

    feed.resolve({
      type: 'record',
      kind: 'feed',
      record: {uri: 'at://did:plc:alice/app.bsky.feed.generator/custom'},
    } as unknown as ResolvedLink)
    await flush()
    expect(store.getState().posts['post-id'].attachments.record).toMatchObject({
      state: 'resolved',
      kind: 'feed',
    })
    store.destroy()
  })

  test('a restored record is fetched again and fails its quote checks like a pasted one', async () => {
    jest.mocked(resolveLink).mockRejectedValue(new EmbeddingDisabledError())
    const store = createTestStore({
      initialState: await draftToInitialState({
        draftId: 'draft-quote',
        draft: {
          posts: [
            draftPost({
              embedRecords: [
                {
                  record: {
                    uri: 'at://did:plc:example/app.bsky.feed.post/abc',
                    cid: 'bafyreiexample',
                  },
                },
              ],
            }),
          ],
        },
        loadedMedia: new Map(),
      }),
      __createId: () => 'post-id',
    })
    await flush()

    expect(jest.mocked(resolveLink)).toHaveBeenCalledWith(
      expect.anything(),
      'https://bsky.app/profile/did:plc:example/post/abc',
    )
    expect(store.getState().posts['post-id'].attachments.record).toEqual({
      state: 'failed',
      uri: 'https://bsky.app/profile/did:plc:example/post/abc',
      code: 'embedding-disabled',
      retryable: false,
    })
    store.destroy()
  })

  test('opens without media that did not load, like the existing composer', async () => {
    const labels = {
      $type: 'com.atproto.label.defs#selfLabels' as const,
      values: [{val: 'nudity'}],
    }
    const initial = await draftToInitialState({
      draftId: 'missing',
      draft: {
        posts: [
          draftPost({
            labels,
            embedImages: [
              imageRef('image:here', 'kept'),
              imageRef('image:gone'),
            ],
          }),
          draftPost({labels, embedImages: [imageRef('image:gone-too')]}),
          draftPost({
            embedVideos: [{localRef: {path: 'video:video/mp4:gone.mp4'}}],
          }),
        ],
      },
      loadedMedia: new Map([['image:here', 'file:///here.jpg']]),
    })
    const [partial, emptied, video] = initial.posts ?? []
    expect(partial.labels).toEqual(['nudity'])
    expect(partial.attachments?.media).toEqual({
      kind: 'images',
      items: [
        {uri: 'file:///here.jpg', altText: 'kept', localRefPath: 'image:here'},
      ],
    })
    /* Nothing left to label, so the labels go too. */
    expect(emptied.labels).toEqual([])
    expect(emptied.attachments?.media).toBeUndefined()
    expect(emptied.text).toBe('draft text')
    expect(video.attachments?.media).toBeUndefined()
  })

  test('surfaces unsupported content', async () => {
    await expect(
      draftToInitialState({
        draftId: 'unsupported-gallery',
        draft: {
          posts: [
            draftPost({
              embedGallery: {items: [{unknown: true} as never]},
            }),
          ],
        },
        loadedMedia: new Map(),
      }),
    ).rejects.toMatchObject({code: 'unsupported-gallery-entry'})

    await expect(
      draftToInitialState({
        draftId: 'unsupported',
        draft: {
          posts: [
            draftPost({
              embedRecords: [
                {
                  record: {
                    uri: 'at://did:plc:example/app.bsky.graph.mute/one',
                    cid: 'cid',
                  },
                },
              ],
            }),
          ],
        },
        loadedMedia: new Map(),
      }),
    ).rejects.toMatchObject({
      code: 'unsupported-record',
    })
  })

  test('feeds each normalized adapter result directly into a clean store snapshot', async () => {
    const {attempts, workers} = manualUploadWorkers()
    const initial = await composerOptsToInitialState({
      composerOpts: {
        quote: {
          ...postRef,
          author: profile,
          text: 'quote',
        } as unknown as app.bsky.feed.defs.PostView,
        replyTo: {
          ...postRef,
          text: 'parent',
          author: profile,
        },
        imageUris: [{uri: 'file:///image.jpg', width: 1, height: 1}],
      },
    })
    const store = createTestStore({
      initialState: initial,
      __createId: (() => {
        let id = 0
        return () => `id-${++id}`
      })(),
      __uploadWorkers: workers,
    })
    const post = Object.values(store.getState().posts)[0]
    expect(store.getState().isDirty).toBe(false)
    expect(store.getState().replyTo).toMatchObject({
      uri: postRef.uri,
      text: 'parent',
    })
    expect(post.attachments.record).toMatchObject({kind: 'post'})
    expect(post.attachments.media).toMatchObject({kind: 'images'})
    expect(attempts).toHaveLength(1)
    store.destroy()

    const draftInitial = await draftToInitialState({
      draftId: 'draft-store',
      draft: {posts: [draftPost({text: 'draft text'})]},
      loadedMedia: new Map(),
    })
    const draftStore = createTestStore({
      initialState: draftInitial,
      __createId: () => 'draft-post-id',
    })
    expect(Object.values(draftStore.getState().posts)[0].text).toBe(
      'draft text',
    )
    expect(draftStore.getState().isDirty).toBe(false)
    draftStore.destroy()
  })
})

describe('topics', () => {
  test('both adapters carry the initial topic display value', async () => {
    const fromIntent = await composerOptsToInitialState({
      composerOpts: {text: 'hi', topic: {value: 'Cats'}},
    })
    expect(fromIntent.posts?.[0].topic).toBe('Cats')

    const fromDraft = await draftToInitialState({
      draftId: 'draft-topic',
      draft: {posts: [draftPost({topic: {value: 'Dogs'}}), draftPost()]},
      loadedMedia: new Map(),
    })
    expect(fromDraft.posts?.map(post => post.topic)).toEqual([
      'Dogs',
      undefined,
    ])
  })
})
