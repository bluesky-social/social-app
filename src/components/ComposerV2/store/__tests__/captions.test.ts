import {type BlobRef} from '@atproto/lex'
import {describe, expect, jest, test} from '@jest/globals'

/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve', () => {
  class EmbeddingDisabledError extends Error {}
  return {resolveLink: jest.fn(), EmbeddingDisabledError}
})

import {type LinkResolvers} from '#/lib/api/resolve'
import {type ComposerOnError} from '#/components/ComposerV2/errorReporting'
import {createThreadStore} from '#/components/ComposerV2/store'
import {
  completedJobClient,
  manualUploadWorkers,
  realUploadWorkers,
  testUploadRuntime,
} from '#/components/ComposerV2/store/__tests__/uploadTestUtils'
import {getCaptionsReadiness} from '#/components/ComposerV2/store/captions'
import {type VideoCaption} from '#/components/ComposerV2/store/types'
import {
  type CaptionUploadDependencies,
  type VideoUploadDependencies,
} from '#/components/ComposerV2/store/uploads/workers'

const resolvers = {} as LinkResolvers

const blob = (name: string) =>
  ({
    $type: 'blob',
    ref: {$link: name},
    mimeType: 'text/vtt',
    size: 1,
  }) as unknown as BlobRef

const english = {lang: 'en', content: 'english'}
const german = {lang: 'de', content: 'german'}

function setup({
  captions = [english],
  onError = jest.fn<ComposerOnError>(),
}: {captions?: VideoCaption[]; onError?: ComposerOnError} = {}) {
  const manual = manualUploadWorkers()
  let id = 0
  const store = createThreadStore({
    defaultLanguages: [],
    ...testUploadRuntime,
    resolvers,
    onError,
    __createId: () => `id-${++id}`,
    __uploadWorkers: manual.workers,
    initialState: {
      posts: [
        {
          attachments: {
            media: {
              kind: 'video',
              item: {
                uri: 'file:///tmp/a.mp4',
                width: 1920,
                height: 1080,
                mimeType: 'video/mp4',
                captions,
              },
            },
          },
        },
      ],
    },
  })
  const video = () => {
    const postId = Object.keys(store.getState().posts)[0]
    const media = store.getState().posts[postId].attachments.media
    if (media?.state !== 'resolved' || media.kind !== 'video') {
      throw new Error('expected a video attachment')
    }
    return {postId, item: media.item}
  }
  /** The latest caption upload the store started for these contents. */
  const captionUpload = (caption: VideoCaption) => {
    const found = manual.captionUploads.findLast(
      upload =>
        upload.caption.lang === caption.lang &&
        upload.caption.content === caption.content,
    )
    if (!found) throw new Error(`no upload for ${caption.lang}`)
    return found
  }
  return {store, manual, video, captionUpload, onError}
}

describe('caption uploads are independent of the video upload', () => {
  test('captions upload as soon as the video is added, beside its attempt', () => {
    const {store, manual, video} = setup({captions: [english, german]})
    expect(manual.attempts).toHaveLength(1)
    expect(manual.captionUploads.map(upload => upload.caption)).toEqual([
      english,
      german,
    ])
    expect(video().item.captionUploads).toEqual([
      {...english, state: 'uploading'},
      {...german, state: 'uploading'},
    ])
    store.destroy()
  })

  test.each(['compressing', 'uploading', 'processing'] as const)(
    'editing captions while %s never cancels or restarts the video',
    phase => {
      const {store, manual, video} = setup()
      manual.attempts[0].report({state: 'uploading', phase, progress: 0.5})
      const {postId, item} = video()

      store.actions.setVideoCaptions(postId, item.id, [
        {lang: 'en', content: 'edited'},
        german,
      ])

      expect(manual.attempts).toHaveLength(1)
      expect(manual.attempts[0].cancel).not.toHaveBeenCalled()
      expect(video().item.upload).toEqual({
        state: 'uploading',
        phase,
        progress: 0.5,
      })
      /* The old English upload is cancelled; new contents start uploading. */
      expect(manual.captionUploads[0].cancel).toHaveBeenCalled()
      expect(manual.captionUploads.slice(1).map(u => u.caption)).toEqual([
        {lang: 'en', content: 'edited'},
        german,
      ])
      store.destroy()
    },
  )

  test('a result for edited text is ignored and never becomes ready', () => {
    const {store, manual, video, captionUpload} = setup()
    const {postId, item} = video()
    manual.attempts[0].report({state: 'uploaded', blob: blob('video')})
    const stale = captionUpload(english)

    store.actions.setVideoCaptions(postId, item.id, [
      {lang: 'en', content: 'edited'},
    ])
    stale.succeed(blob('stale'))

    expect(video().item.captionUploads).toEqual([
      {lang: 'en', content: 'edited', state: 'uploading'},
    ])
    expect(getCaptionsReadiness({item: video().item})).toEqual({
      state: 'not-ready',
    })

    const edited = blob('edited')
    captionUpload({lang: 'en', content: 'edited'}).succeed(edited)
    expect(getCaptionsReadiness({item: video().item})).toEqual({
      state: 'ready',
      captions: [{lang: 'en', file: edited}],
    })
    store.destroy()
  })

  test('removing a caption from an uploaded video restarts nothing', () => {
    const {store, manual, video, captionUpload} = setup({
      captions: [english, german],
    })
    const {postId, item} = video()
    const videoBlob = blob('video')
    manual.attempts[0].report({state: 'uploaded', blob: videoBlob})
    const englishBlob = blob('english')
    captionUpload(english).succeed(englishBlob)
    captionUpload(german).succeed(blob('german'))

    store.actions.setVideoCaptions(postId, item.id, [english])

    const after = video().item
    expect(manual.attempts).toHaveLength(1)
    expect(manual.captionUploads).toHaveLength(2)
    expect(after.upload).toEqual({state: 'uploaded', blob: videoBlob})
    expect(after.captionUploads).toEqual([
      {...english, state: 'uploaded', blob: englishBlob},
    ])
    expect(store.getState().isDirty).toBe(true)
    store.destroy()
  })

  test('removing the video or destroying the store cancels caption uploads', () => {
    const {store, manual, video} = setup({captions: [english]})
    store.actions.removeMediaItem(video().postId, video().item.id)
    expect(manual.captionUploads[0].cancel).toHaveBeenCalled()

    const second = setup({captions: [german]})
    second.store.destroy()
    expect(second.manual.captionUploads[0].cancel).toHaveBeenCalled()
    store.destroy()
  })
})

describe('caption failures', () => {
  test('fail per caption, report once, and retry without the video', () => {
    const onError = jest.fn<ComposerOnError>()
    const {store, manual, video, captionUpload} = setup({
      captions: [english, german],
      onError,
    })
    const {postId, item} = video()
    const videoBlob = blob('video')
    manual.attempts[0].report({state: 'uploaded', blob: videoBlob})
    captionUpload(english).succeed(blob('english'))
    const cause = new Error('caption upload failed')
    captionUpload(german).fail({cause})

    expect(video().item.upload).toEqual({state: 'uploaded', blob: videoBlob})
    expect(video().item.captionUploads).toContainEqual({
      ...german,
      state: 'failed',
      code: 'caption-failed',
      retryable: true,
    })
    expect(getCaptionsReadiness({item: video().item})).toEqual({
      state: 'failed',
    })
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError).toHaveBeenCalledWith(
      {
        source: 'upload',
        code: 'caption-failed',
        postId,
        mediaId: item.id,
        kind: 'unexpected',
        recovery: 'retry',
      },
      cause,
    )
    expect(store.getState().isDirty).toBe(false)

    expect(store.actions.retryAllFailedUploads()).toEqual({
      retriedMediaIds: [item.id],
    })
    expect(manual.attempts).toHaveLength(1)
    expect(manual.captionUploads).toHaveLength(3)
    const germanBlob = blob('german')
    captionUpload(german).succeed(germanBlob)
    expect(getCaptionsReadiness({item: video().item})).toMatchObject({
      state: 'ready',
    })
    expect(store.getState().isDirty).toBe(false)
    store.destroy()
  })

  test('removing the failed caption leaves the remaining captions ready', () => {
    const {store, manual, video, captionUpload} = setup({
      captions: [english, german],
    })
    const {postId, item} = video()
    manual.attempts[0].report({state: 'uploaded', blob: blob('video')})
    const englishBlob = blob('english')
    captionUpload(english).succeed(englishBlob)
    captionUpload(german).fail()

    store.actions.setVideoCaptions(postId, item.id, [english])

    expect(manual.captionUploads).toHaveLength(2)
    expect(video().item.captionUploads).toEqual([
      {...english, state: 'uploaded', blob: englishBlob},
    ])
    expect(getCaptionsReadiness({item: video().item})).toEqual({
      state: 'ready',
      captions: [{lang: 'en', file: englishBlob}],
    })
    store.destroy()
  })

  test('a failed video retries without re-uploading its captions', () => {
    const {store, manual, video, captionUpload} = setup()
    captionUpload(english).succeed(blob('english'))
    manual.attempts[0].report({
      state: 'failed',
      code: 'network',
      retryable: true,
    })

    store.actions.retryMediaUpload(video().postId, video().item.id)

    expect(manual.attempts).toHaveLength(2)
    expect(manual.captionUploads).toHaveLength(1)
    store.destroy()
  })
})

describe('a caption worker that throws synchronously', () => {
  test('fails only its caption, starts the rest, and rethrows', () => {
    const onError = jest.fn<ComposerOnError>()
    const {store, manual, video} = setup({captions: [], onError})
    const cause = new Error('worker startup')
    const start = manual.workers.startCaptionUpload!
    manual.workers.startCaptionUpload = options => {
      if (options.caption.lang === german.lang) throw cause
      return start(options)
    }

    expect(() =>
      store.actions.setVideoCaptions(video().postId, video().item.id, [
        german,
        english,
      ]),
    ).toThrow(cause)
    expect(video().item.captionUploads).toEqual([
      {
        ...german,
        state: 'failed',
        code: 'caption-failed',
        retryable: false,
      },
      {...english, state: 'uploading'},
    ])
    expect(manual.captionUploads.map(upload => upload.caption)).toEqual([
      english,
    ])
    expect(onError).toHaveBeenCalledTimes(1)
    expect(onError.mock.calls[0][0].code).toBe('upload-start-failed')
    store.destroy()
  })
})

describe('setVideoCaptions', () => {
  test('identical captions change nothing', () => {
    const {store, manual, video} = setup()
    const before = store.getState()
    const notified = jest.fn()
    store.subscribe(notified)

    store.actions.setVideoCaptions(video().postId, video().item.id, [
      {...english},
    ])

    expect(store.getState()).toBe(before)
    expect(notified).not.toHaveBeenCalled()
    expect(manual.captionUploads).toHaveLength(1)
    store.destroy()
  })

  test('ignores non-videos and destroyed stores', () => {
    const {store, manual, video} = setup()
    const {postId, item} = video()
    const notified = jest.fn()
    store.subscribe(notified)
    store.actions.setVideoCaptions(postId, 'missing-media', [german])
    expect(notified).not.toHaveBeenCalled()

    store.destroy()
    store.actions.setVideoCaptions(postId, item.id, [german])
    expect(manual.captionUploads).toHaveLength(1)
  })
})

describe('subscribers calling back into the store', () => {
  /**
   * Every caption state marks as uploading has a live (uncancelled) upload,
   * and every live upload is for a current caption of a live video.
   */
  function expectUploadsMatchState({
    manual,
    item,
  }: {
    manual: ReturnType<typeof setup>['manual']
    item: ReturnType<ReturnType<typeof setup>['video']>['item']
  }) {
    const live = manual.captionUploads.filter(
      upload => upload.cancel.mock.calls.length === 0,
    )
    const uploading = item.captionUploads.filter(
      upload => upload.state === 'uploading',
    )
    expect(live.map(upload => upload.caption)).toEqual(
      expect.arrayContaining(
        uploading.map(({lang, content}) => ({lang, content})),
      ),
    )
    for (const upload of live) {
      expect(item.captions).toContainEqual(upload.caption)
    }
  }

  test('newer captions set during a caption edit keep their uploads', () => {
    const {store, manual, video} = setup()
    const {postId, item} = video()
    let armed = true
    store.subscribe(() => {
      if (!armed) return
      armed = false
      store.actions.setVideoCaptions(postId, item.id, [german])
    })

    store.actions.setVideoCaptions(postId, item.id, [
      {lang: 'en', content: 'edited'},
    ])

    const after = video().item
    expect(after.captions).toEqual([german])
    expect(after.captionUploads).toEqual([{...german, state: 'uploading'}])
    expectUploadsMatchState({manual, item: after})
    store.destroy()
  })

  test('no upload starts for a video removed while captions are marked', () => {
    const {store, manual, video} = setup()
    const {postId, item} = video()
    store.subscribe(() => {
      const live = store.getState().posts[postId]?.attachments.media
      if (live?.state !== 'resolved' || live.kind !== 'video') return
      if (live.item.captionUploads.some(upload => upload.lang === 'de')) {
        store.actions.removeMediaItem(postId, item.id)
      }
    })

    store.actions.setVideoCaptions(postId, item.id, [english, german])

    expect(store.getState().posts[postId].attachments.media).toBeUndefined()
    expect(
      manual.captionUploads.filter(upload => upload.caption.lang === 'de'),
    ).toEqual([])
    store.destroy()
  })

  test('no upload starts for a caption superseded while it was marked', () => {
    const {store, manual, video} = setup()
    const {postId, item} = video()
    const edited = {lang: 'de', content: 'edited'}
    store.subscribe(() => {
      const current = video().item
      if (current.captionUploads.some(upload => upload.content === 'german')) {
        store.actions.setVideoCaptions(postId, item.id, [english, edited])
      }
    })

    store.actions.setVideoCaptions(postId, item.id, [english, german])

    const after = video().item
    expect(after.captions).toEqual([english, edited])
    expect(
      manual.captionUploads.filter(
        upload => upload.caption.content === 'german',
      ),
    ).toEqual([])
    expectUploadsMatchState({manual, item: after})
    store.destroy()
  })
})

describe('caption language validation', () => {
  test('rejects blank and duplicate languages without changing anything', () => {
    const {store, manual, video} = setup()
    const {postId, item} = video()
    const before = video().item
    const notified = jest.fn()
    store.subscribe(notified)

    expect(
      store.actions.setVideoCaptions(postId, item.id, [
        {lang: 'en', content: 'ok'},
        {lang: '  ', content: 'blank'},
      ]),
    ).toEqual({ok: false, code: 'missing-caption-language'})
    expect(
      store.actions.setVideoCaptions(postId, item.id, [
        {lang: 'en', content: 'first'},
        {lang: ' en ', content: 'second'},
      ]),
    ).toEqual({ok: false, code: 'duplicate-caption-language'})

    expect(video().item).toBe(before)
    expect(notified).not.toHaveBeenCalled()
    expect(manual.captionUploads).toHaveLength(1)
    store.destroy()
  })

  test('accepts valid input and trims languages', () => {
    const {store, video} = setup()
    const {postId, item} = video()

    expect(
      store.actions.setVideoCaptions(postId, item.id, [
        {lang: ' en ', content: 'edited'},
        german,
      ]),
    ).toEqual({ok: true})

    expect(video().item.captions).toEqual([
      {lang: 'en', content: 'edited'},
      german,
    ])
    store.destroy()
  })

  test('inbound captions drop blank languages and later duplicates', () => {
    const {store, video} = setup({
      captions: [
        {lang: ' en ', content: 'first'},
        {lang: '', content: 'blank'},
        {lang: 'en', content: 'duplicate'},
        german,
      ],
    })
    expect(video().item.captions).toEqual([
      {lang: 'en', content: 'first'},
      german,
    ])
    store.destroy()
  })
})

test('real workers: a caption edit mid-upload neither recompresses nor re-uploads the video', async () => {
  const videoBlob = blob('video')
  let finishUpload!: () => void
  const uploadVideo = jest
    .fn<VideoUploadDependencies['uploadVideo']>()
    .mockImplementation(
      () =>
        new Promise(resolve => {
          finishUpload = () =>
            resolve({
              state: 'JOB_STATE_COMPLETED',
              jobId: 'job-1',
              did: 'did:plc:example',
              blob: videoBlob,
            })
        }),
    )
  const compressVideo = jest
    .fn<VideoUploadDependencies['compressVideo']>()
    .mockResolvedValue({
      uri: 'file:///compressed.mp4',
      size: 100,
      mimeType: 'video/mp4',
    })
  const uploadBlob = jest
    .fn<CaptionUploadDependencies['uploadBlob']>()
    .mockImplementation(async (_client, input) => ({
      blob: blob(await (input as Blob).text()),
    }))
  let id = 0
  const store = createThreadStore({
    defaultLanguages: [],
    ...testUploadRuntime,
    resolvers,
    __createId: () => `id-${++id}`,
    initialState: {
      posts: [
        {
          attachments: {
            media: {
              kind: 'video',
              item: {
                uri: 'file:///tmp/a.mp4',
                width: 1920,
                height: 1080,
                mimeType: 'video/mp4',
                duration: 1000,
                fileSize: 100,
                captions: [english],
              },
            },
          },
        },
      ],
    },
    __uploadWorkers: realUploadWorkers({
      video: {
        compressVideo,
        uploadVideo,
        createVideoServiceClient: completedJobClient({blob: videoBlob}),
      },
      caption: {uploadBlob},
    }),
  })
  const video = () => {
    const postId = Object.keys(store.getState().posts)[0]
    const media = store.getState().posts[postId].attachments.media
    if (media?.state !== 'resolved' || media.kind !== 'video') {
      throw new Error('expected a video attachment')
    }
    return {postId, item: media.item}
  }
  const settled = () =>
    new Promise<void>(resolve => {
      const check = () => {
        const {item} = video()
        if (
          item.upload.state === 'uploaded' &&
          getCaptionsReadiness({item}).state === 'ready'
        ) {
          unsubscribe()
          resolve()
        }
      }
      const unsubscribe = store.subscribe(check)
      check()
    })
  try {
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(uploadVideo).toHaveBeenCalledTimes(1)
    const {postId, item} = video()
    store.actions.setVideoCaptions(postId, item.id, [
      {lang: 'en', content: 'edited'},
    ])
    finishUpload()
    await settled()

    expect(compressVideo).toHaveBeenCalledTimes(1)
    expect(uploadVideo).toHaveBeenCalledTimes(1)
    expect(uploadBlob.mock.calls.map(([, , mime]) => mime)).toEqual([
      'text/vtt',
      'text/vtt',
    ])
    expect(getCaptionsReadiness({item: video().item})).toEqual({
      state: 'ready',
      captions: [{lang: 'en', file: blob('edited')}],
    })
  } finally {
    store.destroy()
  }
})
