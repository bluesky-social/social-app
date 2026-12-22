import {type BlobRef, type Client} from '@atproto/lex'
import {afterEach, describe, expect, jest, test} from '@jest/globals'

let mockIsWeb = false
jest.mock('#/env', () =>
  /* A getter keeps IS_WEB live; object spread would copy its current value. */
  Object.defineProperty({...jest.requireActual<object>('#/env')}, 'IS_WEB', {
    get: () => mockIsWeb,
  }),
)

/* Avoid loading the UI module chain through the real link resolver. */
jest.mock('#/lib/api/resolve')

import {AbortError} from '#/lib/async/cancelable'
import {VIDEO_MAX_SIZE} from '#/lib/constants'
import {type PickerImage} from '#/lib/media/picker.shared'
import {VideoTooLargeError} from '#/lib/media/video/errors'
import {type CompressedVideo} from '#/lib/media/video/types'
import {
  completedJobClient,
  createTestStore,
  deferred,
  fakeImageDependencies,
  fakeUploadAttempt,
  fakeVideoDependencies,
  flush,
  noopVideoTelemetry,
  realUploadWorkers,
} from '#/features/composer/__tests__/testUtils'
import {getMediaItems} from '#/features/composer/store/media'
import {
  type PostMediaImage,
  type PostMediaVideo,
  type ThreadStoreInitialState,
  type UploadStatus,
} from '#/features/composer/store/types'
import {createConcurrencyLimit} from '#/features/composer/store/uploads/createConcurrencyLimit'
import {
  type CaptionUploadDependencies,
  type ImageUploadDependencies,
  startCaptionUpload,
  startImageUpload,
  startVideoUpload,
  type VideoUploadAttempt,
  type VideoUploadDependencies,
} from '#/features/composer/store/uploads/workers'
import {app} from '#/lexicons'

afterEach(() => {
  mockIsWeb = false
})

const blob = (name: string) =>
  ({
    $type: 'blob',
    ref: {$link: name},
    mimeType: 'image/jpeg',
    size: 1,
  }) as unknown as BlobRef

function image(overrides: Partial<PostMediaImage> = {}): PostMediaImage {
  return {
    kind: 'image',
    id: 'image-1',
    postId: 'post-1',
    uri: 'file:///source.jpg',
    width: 1200,
    height: 800,
    altText: 'alt survives',
    localRefPath: 'image:one',
    upload: {state: 'pending'},
    ...overrides,
  }
}

function video(overrides: Partial<PostMediaVideo> = {}): PostMediaVideo {
  return {
    kind: 'video',
    id: 'video-1',
    postId: 'post-1',
    uri: 'file:///source.mp4',
    width: 1920,
    height: 1080,
    mimeType: 'video/mp4',
    altText: 'video alt',
    localRefPath: 'video:one',
    captions: [{lang: 'en', content: 'WEBVTT\n'}],
    captionUploads: [],
    upload: {state: 'pending'},
    ...overrides,
  }
}

/** Complete native source metadata, so preparation reads nothing. */
const completeSource = {duration: 1000, fileSize: 1000}

/** A real File whose reported size can exceed what a test should allocate. */
function webFile({
  type,
  size = 1000,
  name = 'source',
}: {
  type: string
  size?: number
  name?: string
}) {
  const file = new File(['bytes'], name, {type})
  Object.defineProperty(file, 'size', {value: size})
  return file
}

const pdsClient = {} as Client
const runtime = {
  pdsClient,
  pdsUrl: 'https://pds.example',
  metric: jest.fn(),
}

/**
 * Runs the real video worker with captions omitted. Unlisted dependencies are
 * strict fakes that fail the upload if reached, so each test states exactly
 * which metadata helpers its source is allowed to use.
 */
async function runVideo({
  media,
  compressed = {
    uri: 'file:///compressed.mp4',
    size: 100,
    mimeType: 'video/mp4',
  },
  compressError,
  dependencies = {},
}: {
  media: Partial<PostMediaVideo>
  compressed?: CompressedVideo
  compressError?: Error
  dependencies?: Partial<VideoUploadDependencies>
}) {
  const statuses: UploadStatus[] = []
  const prepared = jest.fn()
  const sourceMetadata = jest.fn()
  const compressVideo = jest.fn<VideoUploadDependencies['compressVideo']>(() =>
    compressError ? Promise.reject(compressError) : Promise.resolve(compressed),
  )
  const uploadVideo = jest.fn(
    (_args: Parameters<VideoUploadDependencies['uploadVideo']>[0]) =>
      Promise.resolve({
        state: 'JOB_STATE_COMPLETED',
        jobId: 'job-1',
        blob: blob('video'),
      }),
  )
  startVideoUpload({
    media: video({captions: [], ...media}),
    ...runtime,
    ...fakeVideoDependencies({
      compressVideo,
      uploadVideo: uploadVideo as never,
      createVideoServiceClient: completedJobClient({blob: blob('video')}),
      ...dependencies,
    }),
    attempt: recordingAttempt({
      statuses,
      setCompressionResult: prepared,
      setSourceMetadata: sourceMetadata,
    }),
  })
  await flush()
  return {statuses, prepared, sourceMetadata, compressVideo, uploadVideo}
}

/** An attempt that records every status it is given, failures included. */
function recordingAttempt({
  statuses,
  ...overrides
}: {statuses: UploadStatus[]} & Partial<VideoUploadAttempt>) {
  return fakeUploadAttempt({
    reportStatus: ({status}) => {
      statuses.push(status)
    },
    reportFailure: ({status}) => {
      statuses.push(status)
    },
    ...overrides,
  })
}

/** The asset the compressor received. */
function compressedAsset(
  compressVideo: jest.Mock<VideoUploadDependencies['compressVideo']>,
) {
  expect(compressVideo).toHaveBeenCalledTimes(1)
  return compressVideo.mock.calls[0][0]
}

describe('real media workers', () => {
  test('compresses an image before uploading the transformed output', async () => {
    const statuses: UploadStatus[] = []
    const prepared = jest.fn()
    const compressImage = jest.fn<ImageUploadDependencies['compressImage']>(
      () =>
        Promise.resolve({
          path: 'file:///compressed.jpg',
          width: 400,
          height: 300,
          mime: 'image/jpeg',
          size: 123,
        }),
    )
    const uploadBlob = jest.fn<ImageUploadDependencies['uploadBlob']>(() =>
      Promise.resolve({blob: blob('image')}),
    )

    startImageUpload({
      media: image(),
      ...runtime,
      ...fakeImageDependencies({compressImage, uploadBlob}),
      attempt: recordingAttempt({statuses, setCompressionResult: prepared}),
    })
    await flush()

    expect(compressImage).toHaveBeenCalledWith(
      expect.objectContaining({
        source: expect.objectContaining({
          path: 'file:///source.jpg',
          width: 1200,
          height: 800,
        }),
      }),
      {maxDimension: 4000, maxSize: 2000000},
    )
    expect(uploadBlob).toHaveBeenCalledWith(
      expect.anything(),
      'file:///compressed.jpg',
      'image/jpeg',
      expect.any(AbortSignal),
    )
    expect(prepared).toHaveBeenCalledWith({
      prepared: {
        width: 400,
        height: 300,
        mimeType: 'image/jpeg',
        aspectRatio: {width: 400, height: 300},
        size: 123,
      },
    })
    expect(statuses.at(-1)).toEqual({state: 'uploaded', blob: blob('image')})
  })

  test('an AbortError that is not our cancellation fails the image retryably', async () => {
    const statuses: UploadStatus[] = []
    const uploadBlob = jest.fn()
    startImageUpload({
      media: image(),
      ...runtime,
      ...fakeImageDependencies({
        compressImage: () =>
          Promise.reject(
            Object.assign(new Error('foreign'), {name: 'AbortError'}),
          ),
        uploadBlob: uploadBlob as never,
      }),
      attempt: recordingAttempt({statuses}),
    })
    await flush()

    expect(uploadBlob).not.toHaveBeenCalled()
    expect(statuses.at(-1)).toMatchObject({
      state: 'failed',
      retryable: true,
    })
  })

  test('an AbortError that is not our cancellation fails the video retryably', async () => {
    const {statuses, uploadVideo} = await runVideo({
      media: completeSource,
      compressError: Object.assign(new Error('foreign'), {name: 'AbortError'}),
    })

    expect(uploadVideo).not.toHaveBeenCalled()
    expect(statuses.at(-1)).toMatchObject({
      state: 'failed',
      retryable: true,
    })
  })

  test('does not begin image upload after cancellation during uncancellable compression', async () => {
    let resolveCompression!: (value: {
      path: string
      width: number
      height: number
      mime: string
    }) => void
    const compressImage = jest.fn(
      () => new Promise(resolve => (resolveCompression = resolve)),
    )
    const uploadBlob = jest.fn()
    const statuses: UploadStatus[] = []
    const task = startImageUpload({
      media: image(),
      ...runtime,
      ...fakeImageDependencies({
        compressImage: compressImage as never,
        uploadBlob: uploadBlob as never,
      }),
      attempt: recordingAttempt({statuses}),
    })
    await flush()
    expect(compressImage).toHaveBeenCalledTimes(1)
    task.cancel()
    resolveCompression({
      path: 'file:///compressed.jpg',
      width: 1,
      height: 1,
      mime: 'image/jpeg',
    })
    await flush()

    expect(uploadBlob).not.toHaveBeenCalled()
    expect(statuses).toEqual([{state: 'uploading', phase: 'compressing'}])
  })

  test('rejects invalid video metadata as terminal without compressing', async () => {
    const compressVideo = jest.fn()
    const statuses: UploadStatus[] = []
    startVideoUpload({
      media: video(),
      ...runtime,
      ...fakeVideoDependencies({
        getVideoMetadata: () =>
          Promise.resolve({
            uri: 'file:///source.mp4',
            mimeType: 'video/mp4',
            width: 1920,
            height: 1080,
            duration: 10 * 60 * 1000 + 1,
          }),
        compressVideo: compressVideo as never,
      }),
      attempt: recordingAttempt({statuses}),
    })
    await flush()

    expect(compressVideo).not.toHaveBeenCalled()
    expect(statuses.at(-1)).toMatchObject({
      state: 'failed',
      code: 'video-too-long',
      retryable: false,
    })
  })

  describe('video source versus upload-output validation', () => {
    test('native: compresses a source above the upload limit and uploads the smaller output', async () => {
      const {statuses, prepared, compressVideo, uploadVideo} = await runVideo({
        media: {...completeSource, fileSize: VIDEO_MAX_SIZE * 2},
        compressed: {
          uri: 'file:///compressed.mp4',
          size: VIDEO_MAX_SIZE - 1,
          mimeType: 'video/mp4',
        },
      })

      expect(compressedAsset(compressVideo)).toMatchObject({
        uri: 'file:///source.mp4',
        fileSize: VIDEO_MAX_SIZE * 2,
      })
      expect(prepared).toHaveBeenCalledWith({
        prepared: expect.objectContaining({size: VIDEO_MAX_SIZE - 1}),
      })
      expect(uploadVideo).toHaveBeenCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({uri: 'file:///compressed.mp4'}),
        }),
      )
      expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })

    test('records source dimensions, not compressor output dimensions, as prepared', async () => {
      const {prepared} = await runVideo({
        media: {...completeSource, width: 3840, height: 2160},
        /* Native compressors report output dimensions the contract omits. */
        compressed: {
          uri: 'file:///compressed.mp4',
          size: 100,
          mimeType: 'video/mp4',
          width: 1920,
          height: 1080,
        } as CompressedVideo,
      })

      expect(prepared).toHaveBeenCalledWith({
        prepared: expect.objectContaining({
          width: 3840,
          height: 2160,
          aspectRatio: {width: 3840, height: 2160},
        }),
      })
    })

    test('native: transcodes a source format outside the upload allowlist', async () => {
      const {statuses, compressVideo, uploadVideo} = await runVideo({
        media: {
          ...completeSource,
          uri: 'file:///source.mkv',
          mimeType: 'video/x-matroska',
        },
      })

      expect(compressedAsset(compressVideo)).toMatchObject({
        mimeType: 'video/x-matroska',
      })
      expect(uploadVideo).toHaveBeenCalledWith(
        expect.objectContaining({
          video: expect.objectContaining({mimeType: 'video/mp4'}),
        }),
      )
      expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })

    test.each([
      ['native', false],
      ['web', true],
    ])(
      '%s: never uploads compressed output above the upload limit',
      async (_platform, isWeb) => {
        mockIsWeb = isWeb
        const {statuses, prepared, compressVideo, uploadVideo} = await runVideo(
          {
            media: {
              ...completeSource,
              fileSize: VIDEO_MAX_SIZE * 2,
              file: isWeb ? webFile({type: 'video/mp4'}) : undefined,
            },
            compressed: {
              uri: 'file:///compressed.mp4',
              size: VIDEO_MAX_SIZE + 1,
              mimeType: 'video/mp4',
            },
          },
        )

        expect(compressVideo).toHaveBeenCalled()
        expect(prepared).not.toHaveBeenCalled()
        expect(uploadVideo).not.toHaveBeenCalled()
        expect(statuses.at(-1)).toMatchObject({
          state: 'failed',
          retryable: false,
        })
      },
    )

    test('web: surfaces the compressor pass-through size rejection without uploading', async () => {
      mockIsWeb = true
      const {statuses, compressVideo, uploadVideo} = await runVideo({
        media: {duration: 1000, file: webFile({type: 'video/mp4'})},
        compressError: new VideoTooLargeError(),
      })

      expect(compressVideo).toHaveBeenCalled()
      expect(uploadVideo).not.toHaveBeenCalled()
      expect(statuses.at(-1)).toMatchObject({
        state: 'failed',
        code: 'video-too-large',
        retryable: false,
      })
    })

    test.each([
      ['zero width', {width: 0}, 'invalid-video-dimensions'],
      ['negative height', {height: -1}, 'invalid-video-dimensions'],
      ['excessive duration', {duration: 10 * 60 * 1000 + 1}, 'video-too-long'],
    ])(
      'native: rejects probed %s before compressing a transcodable oversized source',
      async (_case, probed, code) => {
        const getVideoMetadata = jest.fn<
          VideoUploadDependencies['getVideoMetadata']
        >(() =>
          Promise.resolve({
            uri: 'file:///source.mkv',
            mimeType: 'video/x-matroska',
            width: 1920,
            height: 1080,
            duration: 1000,
            fileSize: VIDEO_MAX_SIZE * 2,
            ...probed,
          }),
        )
        const {statuses, compressVideo} = await runVideo({
          media: {
            uri: 'file:///source.mkv',
            mimeType: undefined,
            width: undefined,
            height: undefined,
          },
          dependencies: {getVideoMetadata},
        })

        expect(getVideoMetadata).toHaveBeenCalledWith(
          'file:///source.mkv',
          undefined,
        )
        expect(compressVideo).not.toHaveBeenCalled()
        expect(statuses.at(-1)).toMatchObject({
          state: 'failed',
          code,
          retryable: false,
        })
      },
    )

    test('native: rejects a known excessive duration without probing', async () => {
      const {statuses, compressVideo} = await runVideo({
        media: {...completeSource, duration: 10 * 60 * 1000 + 1},
      })

      expect(compressVideo).not.toHaveBeenCalled()
      expect(statuses.at(-1)).toMatchObject({code: 'video-too-long'})
    })

    test.each([
      {platform: 'native', isWeb: false, mimeType: 'application/pdf'},
      {platform: 'native', isWeb: false, mimeType: 'image/png'},
      {platform: 'web', isWeb: true, mimeType: 'video/x-matroska'},
    ])(
      '$platform: rejects a $mimeType source it cannot upload or transcode',
      async ({isWeb, mimeType}) => {
        mockIsWeb = isWeb
        const {statuses, compressVideo} = await runVideo({
          media: {
            ...completeSource,
            mimeType,
            file: isWeb ? webFile({type: mimeType}) : undefined,
          },
        })

        expect(compressVideo).not.toHaveBeenCalled()
        expect(statuses.at(-1)).toMatchObject({
          state: 'failed',
          code: 'unsupported-video-format',
          retryable: false,
        })
      },
    )

    test('native: rejects a source whose probe cannot determine a type', async () => {
      const {statuses, compressVideo} = await runVideo({
        media: {uri: 'file:///source', mimeType: undefined},
        dependencies: {
          getVideoMetadata: () =>
            Promise.resolve({uri: 'file:///source', width: 1, height: 1}),
        },
      })

      expect(compressVideo).not.toHaveBeenCalled()
      expect(statuses.at(-1)).toMatchObject({
        code: 'unsupported-video-format',
      })
    })

    test.each([
      ['native', false, {fileSize: VIDEO_MAX_SIZE + 1}],
      [
        'web',
        true,
        {file: webFile({type: 'image/gif', size: VIDEO_MAX_SIZE + 1})},
      ],
    ])(
      '%s: rejects an oversized GIF before compression since GIFs pass through',
      async (_platform, isWeb, source) => {
        mockIsWeb = isWeb
        const {statuses, compressVideo} = await runVideo({
          media: {mimeType: 'image/gif', ...source},
        })

        expect(compressVideo).not.toHaveBeenCalled()
        expect(statuses.at(-1)).toMatchObject({
          state: 'failed',
          retryable: false,
        })
      },
    )

    test.each([
      ['native', false],
      ['web', true],
    ])(
      '%s: passes an acceptable GIF through to upload',
      async (_platform, isWeb) => {
        mockIsWeb = isWeb
        const {statuses, compressVideo, uploadVideo} = await runVideo({
          media: {
            mimeType: 'image/gif',
            fileSize: 1000,
            file: isWeb ? webFile({type: 'image/gif'}) : undefined,
          },
          compressed: {
            uri: 'file:///source.gif',
            size: 1000,
            mimeType: 'image/gif',
            passthroughReason: 'gif',
          },
        })

        expect(compressVideo).toHaveBeenCalled()
        expect(uploadVideo).toHaveBeenCalled()
        expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
      },
    )

    test('web: lets a large allowlisted source reach the compressor', async () => {
      mockIsWeb = true
      const {statuses, compressVideo, uploadVideo} = await runVideo({
        media: {
          mimeType: 'video/webm',
          duration: 1000,
          file: webFile({type: 'video/webm', size: VIDEO_MAX_SIZE * 2}),
        },
      })

      expect(compressVideo).toHaveBeenCalled()
      expect(uploadVideo).toHaveBeenCalled()
      expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })
  })

  describe('video source preparation', () => {
    test('native: complete picker metadata reaches the compressor without probing', async () => {
      const {sourceMetadata, compressVideo, statuses} = await runVideo({
        media: completeSource,
      })

      expect(compressedAsset(compressVideo)).toEqual({
        uri: 'file:///source.mp4',
        file: undefined,
        mimeType: 'video/mp4',
        width: 1920,
        height: 1080,
        duration: 1000,
        fileSize: 1000,
      })
      /* Nothing new: the store keeps the item unchanged. */
      expect(sourceMetadata).toHaveBeenCalledWith({
        metadata: {
          width: 1920,
          height: 1080,
          mimeType: 'video/mp4',
          duration: 1000,
          fileSize: 1000,
        },
      })
      expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })

    test('native: a missing size uses a file stat, not the probe', async () => {
      const getFileSize = jest.fn<VideoUploadDependencies['getFileSize']>(() =>
        Promise.resolve(4321),
      )
      const {sourceMetadata, compressVideo} = await runVideo({
        media: {duration: 1000},
        dependencies: {getFileSize},
      })

      expect(getFileSize).toHaveBeenCalledWith('file:///source.mp4')
      expect(compressedAsset(compressVideo).fileSize).toBe(4321)
      expect(sourceMetadata).toHaveBeenCalledWith({
        metadata: expect.objectContaining({fileSize: 4321}),
      })
    })

    test('native: a failed size stat for video still compresses, without a size', async () => {
      const {compressVideo, statuses} = await runVideo({
        media: {duration: 1000},
        dependencies: {
          getFileSize: () => Promise.reject(new Error('stat failed')),
        },
      })

      expect(compressedAsset(compressVideo).fileSize).toBeUndefined()
      expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })

    test('native: probes a URI only for missing metadata and keeps known values', async () => {
      const getVideoMetadata = jest.fn<
        VideoUploadDependencies['getVideoMetadata']
      >(() =>
        Promise.resolve({
          uri: 'file:///source.mov',
          mimeType: 'video/quicktime',
          width: 1080,
          height: 1920,
          duration: 2500,
          fileSize: 9000,
        }),
      )
      const {sourceMetadata, compressVideo} = await runVideo({
        media: {
          uri: 'file:///source.mov',
          mimeType: 'video/quicktime',
          width: 640,
          height: 480,
        },
        dependencies: {getVideoMetadata},
      })

      expect(getVideoMetadata).toHaveBeenCalledWith(
        'file:///source.mov',
        'video/quicktime',
      )
      expect(compressedAsset(compressVideo)).toMatchObject({
        width: 640,
        height: 480,
        duration: 2500,
        fileSize: 9000,
      })
      expect(sourceMetadata).toHaveBeenCalledWith({
        metadata: expect.objectContaining({duration: 2500, fileSize: 9000}),
      })
    })

    test('native: an intent video with only dimensions is probed for its type and duration', async () => {
      const getVideoMetadata = jest.fn<
        VideoUploadDependencies['getVideoMetadata']
      >(() =>
        Promise.resolve({
          uri: 'file:///shared',
          mimeType: 'video/mp4',
          width: 320,
          height: 240,
          duration: 3000,
          fileSize: 5000,
        }),
      )
      const {sourceMetadata, statuses} = await runVideo({
        media: {uri: 'file:///shared', mimeType: undefined},
        dependencies: {getVideoMetadata},
      })

      expect(getVideoMetadata).toHaveBeenCalledWith('file:///shared', undefined)
      expect(sourceMetadata).toHaveBeenCalledWith({
        metadata: expect.objectContaining({
          mimeType: 'video/mp4',
          duration: 3000,
          fileSize: 5000,
        }),
      })
      expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })

    test.each([
      ['a GIF MIME type', {uri: 'file:///source.mp4', mimeType: 'image/gif'}],
      ['a .gif extension', {uri: 'file:///source.gif', mimeType: undefined}],
      /* An empty MIME type is missing, so the extension still decides. */
      ['an empty MIME type', {uri: 'file:///source.gif', mimeType: ''}],
    ])(
      'native: a GIF identified by %s never reaches the video probe',
      async (_case, source) => {
        const getImageDimensions = jest.fn<
          VideoUploadDependencies['getImageDimensions']
        >(() => Promise.resolve({width: 480, height: 270}))
        const getFileSize = jest.fn<VideoUploadDependencies['getFileSize']>(
          () => Promise.resolve(2048),
        )
        const {sourceMetadata, compressVideo, statuses} = await runVideo({
          media: {width: undefined, height: undefined, ...source},
          compressed: {
            uri: 'file:///source.gif',
            size: 2048,
            mimeType: 'image/gif',
            passthroughReason: 'gif',
          },
          /* getVideoMetadata stays a strict fake: calling it fails the test. */
          dependencies: {getImageDimensions, getFileSize},
        })

        expect(getImageDimensions).toHaveBeenCalledWith(source.uri)
        expect(getFileSize).toHaveBeenCalledWith(source.uri)
        expect(compressedAsset(compressVideo)).toMatchObject({
          mimeType: 'image/gif',
          width: 480,
          height: 270,
          fileSize: 2048,
        })
        expect(sourceMetadata).toHaveBeenCalledWith({
          metadata: expect.objectContaining({
            width: 480,
            height: 270,
            fileSize: 2048,
          }),
        })
        expect(statuses.at(-1)).toMatchObject({state: 'uploaded'})
      },
    )

    test('native: a GIF whose size stat fails is a permanent unreadable-media failure', async () => {
      const {statuses, compressVideo} = await runVideo({
        media: {uri: 'file:///missing.gif', mimeType: 'image/gif'},
        dependencies: {
          getFileSize: () => Promise.reject(new Error('stat failed')),
        },
      })

      expect(compressVideo).not.toHaveBeenCalled()
      expect(statuses.at(-1)).toEqual({
        state: 'failed',
        code: 'unreadable-media',
        retryable: false,
      })
    })

    test('web: a File source gives the probe a File and supplies type and size itself', async () => {
      mockIsWeb = true
      const file = webFile({type: 'video/webm', size: 7777})
      const getVideoMetadata = jest.fn<
        VideoUploadDependencies['getVideoMetadata']
      >(() =>
        Promise.resolve({
          uri: 'blob:metadata',
          mimeType: 'video/webm',
          width: 1280,
          height: 720,
          duration: 4000,
        }),
      )
      const {sourceMetadata, compressVideo} = await runVideo({
        media: {
          uri: 'blob:source',
          mimeType: undefined,
          width: undefined,
          height: undefined,
          file,
        },
        dependencies: {getVideoMetadata},
      })

      expect(getVideoMetadata).toHaveBeenCalledWith(file, 'video/webm')
      expect(compressedAsset(compressVideo)).toMatchObject({
        uri: 'blob:source',
        file,
        mimeType: 'video/webm',
        width: 1280,
        height: 720,
        duration: 4000,
        fileSize: 7777,
      })
      expect(sourceMetadata).toHaveBeenCalledWith({
        metadata: {
          width: 1280,
          height: 720,
          mimeType: 'video/webm',
          duration: 4000,
          fileSize: 7777,
        },
      })
    })

    test('web: a URI-only source is fetched once into a File for the probe', async () => {
      mockIsWeb = true
      const fetched = new Blob(['bytes'], {type: 'video/mp4'})
      const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
        ok: true,
        blob: () => Promise.resolve(fetched),
      } as Response)
      const getVideoMetadata = jest.fn<
        VideoUploadDependencies['getVideoMetadata']
      >(() =>
        Promise.resolve({
          uri: 'blob:metadata',
          width: 1,
          height: 1,
          duration: 1000,
        }),
      )
      try {
        const {compressVideo} = await runVideo({
          media: {uri: 'data:video/mp4;base64,AAAA'},
          dependencies: {getVideoMetadata},
        })

        expect(fetchSpy).toHaveBeenCalledTimes(1)
        expect(fetchSpy).toHaveBeenCalledWith('data:video/mp4;base64,AAAA')
        const probedWith = getVideoMetadata.mock.calls[0][0]
        expect(probedWith).toBeInstanceOf(File)
        expect((probedWith as File).type).toBe('video/mp4')
        /* The compressor reuses the fetched File rather than fetching again. */
        expect(compressedAsset(compressVideo).file).toBe(probedWith)
      } finally {
        fetchSpy.mockRestore()
      }
    })

    test.each([
      ['a blob: URI whose fetch rejects', 'blob:revoked', 'reject'],
      ['a data: URI with a failed response', 'data:video/mp4;base64,AAAA', 404],
    ] as const)(
      'web: %s is a permanent unreadable-media failure',
      async (_case, uri, outcome) => {
        mockIsWeb = true
        const fetchSpy = jest
          .spyOn(globalThis, 'fetch')
          .mockImplementation(() =>
            outcome === 'reject'
              ? Promise.reject(new TypeError('Failed to fetch'))
              : Promise.resolve({ok: false, status: outcome} as Response),
          )
        try {
          const {statuses, compressVideo, uploadVideo} = await runVideo({
            media: {uri, duration: undefined},
          })

          expect(fetchSpy).toHaveBeenCalledWith(uri)
          expect(compressVideo).not.toHaveBeenCalled()
          expect(uploadVideo).not.toHaveBeenCalled()
          expect(statuses.at(-1)).toEqual({
            state: 'failed',
            code: 'unreadable-media',
            retryable: false,
          })
        } finally {
          fetchSpy.mockRestore()
        }
      },
    )

    test('web: a failed remote fetch stays a retryable network error', async () => {
      mockIsWeb = true
      const fetchSpy = jest
        .spyOn(globalThis, 'fetch')
        .mockRejectedValue(new TypeError('Failed to fetch'))
      try {
        const {statuses} = await runVideo({
          media: {uri: 'https://example.com/a.mp4', duration: undefined},
        })

        expect(statuses.at(-1)).toMatchObject({
          state: 'failed',
          code: 'network',
          retryable: true,
        })
      } finally {
        fetchSpy.mockRestore()
      }
    })

    test.each([
      [404, 'unreadable-media', false],
      [408, 'network', true],
      [429, 'network', true],
      [503, 'network', true],
    ] as const)(
      'web: a remote HTTP %i fails as %s (retryable: %s) instead of compressing the error page',
      async (status, code, retryable) => {
        mockIsWeb = true
        const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValue({
          ok: false,
          status,
          blob: () =>
            Promise.resolve(new Blob(['<html>'], {type: 'text/html'})),
        } as Response)
        try {
          const {statuses, compressVideo} = await runVideo({
            media: {
              uri: 'https://example.com/video',
              mimeType: undefined,
              duration: 1000,
            },
          })

          expect(compressVideo).not.toHaveBeenCalled()
          expect(statuses.at(-1)).toEqual({state: 'failed', code, retryable})
        } finally {
          fetchSpy.mockRestore()
        }
      },
    )

    test('web: a complete URI-only source is neither fetched nor probed', async () => {
      mockIsWeb = true
      const fetchSpy = jest.spyOn(globalThis, 'fetch')
      try {
        const {compressVideo} = await runVideo({
          media: {uri: 'blob:source', duration: 1000},
        })

        expect(fetchSpy).not.toHaveBeenCalled()
        expect(compressedAsset(compressVideo)).toMatchObject({
          uri: 'blob:source',
          file: undefined,
          mimeType: 'video/mp4',
        })
      } finally {
        fetchSpy.mockRestore()
      }
    })

    test('web: GIF dimensions come from the image loader, size from the File', async () => {
      mockIsWeb = true
      const getImageDimensions = jest.fn<
        VideoUploadDependencies['getImageDimensions']
      >(() => Promise.resolve({width: 200, height: 100}))
      const {compressVideo} = await runVideo({
        media: {
          uri: 'blob:gif',
          mimeType: undefined,
          width: undefined,
          height: undefined,
          file: webFile({type: 'image/gif', size: 3000}),
        },
        compressed: {
          uri: 'blob:gif',
          size: 3000,
          mimeType: 'image/gif',
          passthroughReason: 'gif',
        },
        dependencies: {getImageDimensions},
      })

      expect(getImageDimensions).toHaveBeenCalledWith('blob:gif')
      expect(compressedAsset(compressVideo)).toMatchObject({
        mimeType: 'image/gif',
        width: 200,
        height: 100,
        fileSize: 3000,
      })
    })

    test('a failed metadata read is a retryable failure that never compresses', async () => {
      const {statuses, sourceMetadata, compressVideo} = await runVideo({
        media: {duration: undefined},
        dependencies: {
          getVideoMetadata: () => Promise.reject(new Error('probe failed')),
        },
      })

      expect(sourceMetadata).not.toHaveBeenCalled()
      expect(compressVideo).not.toHaveBeenCalled()
      expect(statuses.at(-1)).toMatchObject({state: 'failed', retryable: true})
    })
  })

  describe('image source preparation', () => {
    async function runImage({
      media,
      getImageDimensions,
    }: {
      media: Partial<PostMediaImage>
      getImageDimensions?: (
        uri: string,
      ) => Promise<{width: number; height: number}>
    }) {
      const statuses: UploadStatus[] = []
      const sourceMetadata = jest.fn()
      const compressImage = jest.fn<ImageUploadDependencies['compressImage']>(
        () =>
          Promise.resolve({
            path: 'file:///compressed.jpg',
            width: 400,
            height: 300,
            mime: 'image/jpeg',
            size: 123,
          }),
      )
      const uploadBlob = jest.fn<ImageUploadDependencies['uploadBlob']>(() =>
        Promise.resolve({blob: blob('image')}),
      )
      startImageUpload({
        media: image(media),
        ...runtime,
        ...fakeImageDependencies({
          compressImage,
          uploadBlob,
          ...(getImageDimensions ? {getImageDimensions} : {}),
        }),
        attempt: recordingAttempt({
          statuses,
          setSourceMetadata: sourceMetadata,
        }),
      })
      await flush()
      return {statuses, sourceMetadata, compressImage, uploadBlob}
    }

    test.each([
      ['a native pasted file URI', 'file:///tmp/pasted.png', undefined],
      ['a web data URI', 'data:image/png;base64,AAAA', 'image/png'],
      ['a web object URL', 'blob:https://bsky.app/pasted', undefined],
    ])(
      'resolves missing dimensions for %s and hands the source to compression and upload',
      async (_case, uri, mimeType) => {
        const getImageDimensions = jest.fn<
          ImageUploadDependencies['getImageDimensions']
        >(() => Promise.resolve({width: 900, height: 600}))
        const {statuses, sourceMetadata, compressImage, uploadBlob} =
          await runImage({
            media: {uri, width: undefined, height: undefined},
            getImageDimensions,
          })

        expect(getImageDimensions).toHaveBeenCalledWith(uri)
        expect(compressImage).toHaveBeenCalledWith(
          expect.objectContaining({
            source: expect.objectContaining({
              path: uri,
              width: 900,
              height: 600,
            }),
          }),
          expect.anything(),
        )
        expect(sourceMetadata).toHaveBeenCalledWith({
          metadata: {
            width: 900,
            height: 600,
            mimeType,
          },
        })
        expect(uploadBlob).toHaveBeenCalledWith(
          pdsClient,
          'file:///compressed.jpg',
          'image/jpeg',
          expect.any(AbortSignal),
        )
        expect(statuses.at(-1)).toEqual({
          state: 'uploaded',
          blob: blob('image'),
        })
      },
    )

    test('known dimensions and MIME type are not read again', async () => {
      const {sourceMetadata, compressImage} = await runImage({
        media: {mimeType: 'image/webp'},
      })

      expect(compressImage).toHaveBeenCalled()
      expect(sourceMetadata).toHaveBeenCalledWith({
        metadata: {
          width: 1200,
          height: 800,
          mimeType: 'image/webp',
        },
      })
    })

    test('unreadable dimensions fail as terminal validation before compression', async () => {
      const {statuses, compressImage} = await runImage({
        media: {width: undefined, height: undefined},
        getImageDimensions: () => Promise.resolve({width: 0, height: 0}),
      })

      expect(compressImage).not.toHaveBeenCalled()
      expect(statuses.at(-1)).toMatchObject({
        state: 'failed',
        code: 'invalid-image-dimensions',
        retryable: false,
      })
    })
  })

  test('handles an immediately completed video, leaving captions to their own uploads', async () => {
    const statuses: UploadStatus[] = []
    const uploadVideo = jest.fn(
      (_args: Parameters<VideoUploadDependencies['uploadVideo']>[0]) =>
        Promise.resolve({
          state: 'JOB_STATE_COMPLETED',
          jobId: 'job-1',
          blob: blob('video'),
        }),
    )
    startVideoUpload({
      media: video(),
      ...runtime,
      ...fakeVideoDependencies({
        getVideoMetadata: () =>
          Promise.resolve({
            uri: 'file:///source.mp4',
            mimeType: 'video/mp4',
            width: 1920,
            height: 1080,
            duration: 1000,
          }),
        compressVideo: () =>
          Promise.resolve({
            uri: 'file:///compressed.mp4',
            size: 100,
            mimeType: 'video/mp4',
          }),
        uploadVideo: uploadVideo as never,
        createVideoServiceClient: completedJobClient({blob: blob('video')}),
      }),
      attempt: recordingAttempt({statuses}),
    })
    await flush()

    /* The shared video API still calls the account PDS URL `dispatchUrl`. */
    expect(uploadVideo).toHaveBeenCalledWith(
      expect.objectContaining({
        client: pdsClient,
        dispatchUrl: 'https://pds.example',
      }),
    )
    expect(statuses.at(-1)).toEqual({state: 'uploaded', blob: blob('video')})
  })

  test('takes the blob of an immediately completed upload from the job poll, never the raw response', async () => {
    const statuses: UploadStatus[] = []
    /* Untyped JSON from the video service: `ref` is `{$link}`, not a CID. */
    const rawBlob = blob('raw')
    const polledBlob = blob('polled')
    const createVideoServiceClient = completedJobClient({blob: polledBlob})
    startVideoUpload({
      media: video({captions: []}),
      ...runtime,
      ...fakeVideoDependencies({
        getVideoMetadata: () =>
          Promise.resolve({
            uri: 'file:///source.mp4',
            mimeType: 'video/mp4',
            width: 1920,
            height: 1080,
            duration: 1000,
          }),
        compressVideo: () =>
          Promise.resolve({
            uri: 'file:///compressed.mp4',
            size: 100,
            mimeType: 'video/mp4',
          }),
        uploadVideo: (() =>
          Promise.resolve({
            state: 'JOB_STATE_COMPLETED',
            jobId: 'job-1',
            blob: rawBlob,
          })) as never,
        createVideoServiceClient,
      }),
      attempt: recordingAttempt({statuses}),
    })
    await flush()

    expect(createVideoServiceClient.call).toHaveBeenCalledTimes(1)
    expect(createVideoServiceClient.call).toHaveBeenCalledWith(
      app.bsky.video.getJobStatus,
      {jobId: 'job-1'},
      {signal: expect.any(AbortSignal)},
    )
    const last = statuses.at(-1)
    expect(last).toMatchObject({state: 'uploaded'})
    expect(last?.state === 'uploaded' && last.blob).toBe(polledBlob)
  })

  test('polls an unfinished video job until it completes', async () => {
    const statuses: UploadStatus[] = []
    const createVideoServiceClient = jest.fn(() => ({
      call: jest.fn(() =>
        Promise.resolve({
          jobStatus: {
            state: 'JOB_STATE_COMPLETED',
            jobId: 'job-1',
            blob: blob('video'),
          },
        }),
      ),
    }))
    startVideoUpload({
      media: video(),
      ...runtime,
      ...fakeVideoDependencies({
        getVideoMetadata: () =>
          Promise.resolve({
            uri: 'file:///source.mp4',
            mimeType: 'video/mp4',
            width: 1920,
            height: 1080,
            duration: 1000,
          }),
        compressVideo: () =>
          Promise.resolve({
            uri: 'file:///compressed.mp4',
            size: 100,
            mimeType: 'video/mp4',
          }),
        uploadVideo: (() =>
          Promise.resolve({
            state: 'JOB_STATE_ENCODING',
            jobId: 'job-1',
          })) as never,
        createVideoServiceClient: createVideoServiceClient as never,
        sleep: () => Promise.resolve(),
      }),
      attempt: recordingAttempt({statuses}),
    })
    await flush()

    expect(createVideoServiceClient).toHaveBeenCalled()
    expect(statuses.at(-1)).toEqual({state: 'uploaded', blob: blob('video')})
  })

  test('a silent cancel ends the attempt telemetry', async () => {
    const telemetry = {...noopVideoTelemetry(), cancelled: jest.fn()}
    const task = startVideoUpload({
      media: video({captions: []}),
      ...runtime,
      ...fakeVideoDependencies({
        createVideoTelemetry: () => telemetry,
        getVideoMetadata: () =>
          Promise.resolve({
            uri: 'file:///source.mp4',
            mimeType: 'video/mp4',
            width: 1920,
            height: 1080,
            duration: 1000,
          }),
        compressVideo: () =>
          Promise.resolve({
            uri: 'file:///compressed.mp4',
            size: 100,
            mimeType: 'video/mp4',
          }),
        uploadVideo: ({signal}) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => reject(new AbortError()))
          }),
      }),
      attempt: fakeUploadAttempt(),
    })
    await flush()
    expect(telemetry.cancelled).not.toHaveBeenCalled()

    task.cancel()
    await flush()

    expect(telemetry.cancelled).toHaveBeenCalledTimes(1)
  })

  test('videos compress one at a time, and a video cancelled in the queue never compresses', async () => {
    const limitVideoCompression = createConcurrencyLimit({max: 1})
    const gates: Array<ReturnType<typeof deferred<CompressedVideo>>> = []
    const compressVideo = jest.fn((_asset: {uri: string}) => {
      const gate = deferred<CompressedVideo>()
      gates.push(gate)
      return gate.promise
    })
    const start = (name: string) =>
      startVideoUpload({
        media: video({
          id: name,
          uri: `file:///${name}.mp4`,
          captions: [],
          ...completeSource,
        }),
        ...runtime,
        ...fakeVideoDependencies({
          compressVideo,
          limitVideoCompression,
          uploadVideo: ({signal}) =>
            new Promise((_, reject) => {
              signal.addEventListener('abort', () => reject(new AbortError()))
            }),
        }),
        attempt: fakeUploadAttempt(),
      })
    const tasks = ['a', 'b', 'c'].map(start)
    await flush()
    expect(compressVideo.mock.calls.map(([asset]) => asset.uri)).toEqual([
      'file:///a.mp4',
    ])

    tasks[1].cancel()
    gates[0].resolve({
      uri: 'file:///a-out.mp4',
      size: 100,
      mimeType: 'video/mp4',
    })
    await flush()

    expect(compressVideo.mock.calls.map(([asset]) => asset.uri)).toEqual([
      'file:///a.mp4',
      'file:///c.mp4',
    ])
    for (const task of tasks) task.cancel()
    gates[1].resolve({
      uri: 'file:///c-out.mp4',
      size: 100,
      mimeType: 'video/mp4',
    })
    await flush()
  })

  describe('video job polling', () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    /**
     * Runs a video upload to its job poll, answering each poll with
     * `poll(n)`. Sleeping between polls advances a fake clock, so the failure
     * budget can be crossed without waiting.
     */
    function runPolls({poll}: {poll: (n: number) => Promise<unknown>}) {
      let now = 0
      jest.spyOn(Date, 'now').mockImplementation(() => now)
      const statuses: UploadStatus[] = []
      let polls = 0
      const call = jest.fn(
        (_method: unknown, _params: unknown, _options: {signal: AbortSignal}) =>
          poll(++polls),
      )
      const task = startVideoUpload({
        media: video({captions: []}),
        ...runtime,
        ...fakeVideoDependencies({
          getVideoMetadata: () =>
            Promise.resolve({
              uri: 'file:///source.mp4',
              mimeType: 'video/mp4',
              width: 1920,
              height: 1080,
              duration: 1000,
            }),
          compressVideo: () =>
            Promise.resolve({
              uri: 'file:///compressed.mp4',
              size: 100,
              mimeType: 'video/mp4',
            }),
          uploadVideo: (() =>
            Promise.resolve({
              state: 'JOB_STATE_ENCODING',
              jobId: 'job-1',
            })) as never,
          createVideoServiceClient: (() => ({call})) as never,
          sleep: ({ms}) => {
            now += ms
            return Promise.resolve()
          },
        }),
        attempt: recordingAttempt({statuses}),
      })
      return {task, statuses, call, elapsed: () => now}
    }

    const networkFailure = () =>
      Promise.reject(new TypeError('Network request failed'))

    test('keeps polling through failures shorter than the budget', async () => {
      /* Two minutes of failures, far more than five in a row. */
      const failedPolls = 80
      const run = runPolls({
        poll: n =>
          n <= failedPolls
            ? networkFailure()
            : Promise.resolve({
                jobStatus: {
                  state: 'JOB_STATE_COMPLETED',
                  jobId: 'job-1',
                  blob: blob('video'),
                },
              }),
      })
      await flush()

      expect(run.call).toHaveBeenCalledTimes(failedPolls + 1)
      expect(run.statuses.at(-1)).toEqual({
        state: 'uploaded',
        blob: blob('video'),
      })
    })

    test('fails once polls have kept failing for about four minutes', async () => {
      const run = runPolls({poll: networkFailure})
      await flush()

      expect(run.statuses.at(-1)).toMatchObject({
        state: 'failed',
        code: 'network',
        retryable: true,
      })
      expect(run.elapsed()).toBeGreaterThanOrEqual(4 * 60_000)
      expect(run.elapsed()).toBeLessThan(4 * 60_000 + 5_000)
    })

    test('a successful poll restarts the failure budget', async () => {
      /* Three minutes failing, one good poll, three more minutes failing. */
      const run = runPolls({
        poll: n =>
          n === 121
            ? Promise.resolve({
                jobStatus: {state: 'JOB_STATE_ENCODING', jobId: 'job-1'},
              })
            : n === 242
              ? Promise.resolve({
                  jobStatus: {
                    state: 'JOB_STATE_COMPLETED',
                    jobId: 'job-1',
                    blob: blob('video'),
                  },
                })
              : networkFailure(),
      })
      await flush()

      expect(run.statuses.at(-1)).toMatchObject({state: 'uploaded'})
    })

    test('cancelling aborts a poll in flight', async () => {
      const run = runPolls({poll: () => new Promise(() => {})})
      await flush()
      expect(run.call).toHaveBeenCalledTimes(1)
      const {signal} = run.call.mock.calls[0][2]
      expect(signal.aborted).toBe(false)

      run.task.cancel()

      expect(signal.aborted).toBe(true)
    })
  })
})

describe('startCaptionUpload', () => {
  function run({
    uploadBlob,
  }: {
    uploadBlob: CaptionUploadDependencies['uploadBlob']
  }) {
    const attempt = {reportUploaded: jest.fn(), reportFailure: jest.fn()}
    const task = startCaptionUpload({
      ...runtime,
      uploadBlob,
      caption: {lang: 'en', content: 'WEBVTT\n'},
      attempt,
    })
    return {attempt, task}
  }

  test('uploads the caption text as a VTT file to the account PDS', async () => {
    const uploadBlob = jest.fn<CaptionUploadDependencies['uploadBlob']>(() =>
      Promise.resolve({blob: blob('caption')}),
    )
    const {attempt} = run({uploadBlob})
    await flush()

    expect(uploadBlob).toHaveBeenCalledWith(
      runtime.pdsClient,
      expect.any(Blob),
      'text/vtt',
      expect.any(AbortSignal),
    )
    const file = uploadBlob.mock.calls[0][1] as Blob
    expect(file.type).toBe('text/vtt')
    expect(await file.text()).toBe('WEBVTT\n')
    expect(attempt.reportUploaded).toHaveBeenCalledWith({blob: blob('caption')})
  })

  test('classifies a failure as caption-specific and retryable', async () => {
    const cause = new Error('boom')
    const {attempt} = run({uploadBlob: () => Promise.reject(cause)})
    await flush()

    expect(attempt.reportFailure).toHaveBeenCalledWith({
      status: {code: 'caption-failed', retryable: true},
      diagnostic: {kind: 'unexpected', cause},
    })
  })

  test('aborts the upload and reports nothing once cancelled', async () => {
    let uploadSignal: AbortSignal | undefined
    const {attempt, task} = run({
      uploadBlob: (_client, _input, _encoding, signal) => {
        uploadSignal = signal
        return Promise.resolve({blob: blob('caption')})
      },
    })
    task.cancel()
    await flush()

    expect(uploadSignal?.aborted).toBe(true)
    expect(attempt.reportUploaded).not.toHaveBeenCalled()
    expect(attempt.reportFailure).not.toHaveBeenCalled()
  })
})

const known = {width: 400, height: 300}

function compressed(path: string): PickerImage {
  return {path, mime: 'image/jpeg', width: 200, height: 100, size: 10}
}

/**
 * Fake image dependencies whose every step is settled by hand. `inFlight`
 * counts dimension reads and compressions that have started but not settled,
 * and `peak` is the most that ever overlapped.
 */
function createImageFakes() {
  let inFlight = 0
  let peak = 0
  const begin = () => {
    peak = Math.max(peak, ++inFlight)
  }
  const dimensionReads: Array<{
    uri: string
    gate: ReturnType<typeof deferred<{width: number; height: number}>>
  }> = []
  const compressions: Array<{
    uri: string
    gate: ReturnType<typeof deferred<PickerImage>>
  }> = []
  const uploads: Array<{
    path: string
    gate: ReturnType<typeof deferred<{blob: BlobRef}>>
  }> = []
  const getImageDimensions = jest.fn(async (uri: string) => {
    const gate = deferred<{width: number; height: number}>()
    dimensionReads.push({uri, gate})
    begin()
    try {
      return await gate.promise
    } finally {
      inFlight--
    }
  })
  const compressImage = jest.fn(async (image: {source: {path: string}}) => {
    const gate = deferred<PickerImage>()
    compressions.push({uri: image.source.path, gate})
    begin()
    try {
      return await gate.promise
    } finally {
      inFlight--
    }
  })
  const uploadBlob = jest.fn(async (_client: unknown, path: string) => {
    const gate = deferred<{blob: BlobRef}>()
    uploads.push({path, gate})
    return gate.promise
  })
  return {
    dependencies: {getImageDimensions, compressImage, uploadBlob} as Pick<
      ImageUploadDependencies,
      'getImageDimensions' | 'compressImage' | 'uploadBlob'
    >,
    dimensionReads,
    compressions,
    uploads,
    peak: () => peak,
    compressedUris: () => compressions.map(c => c.uri),
  }
}

function makeStore({
  fakes,
  limit,
  initialState,
}: {
  fakes: ReturnType<typeof createImageFakes>
  limit: ReturnType<typeof createConcurrencyLimit>
  initialState?: ThreadStoreInitialState
}) {
  const store = createTestStore({
    initialState,
    __uploadWorkers: realUploadWorkers({
      image: {...fakes.dependencies, limitImageCompression: limit},
    }),
  })
  /* Every upload status the store ever published, to prove nothing failed. */
  const states: string[] = []
  store.subscribe(() => {
    for (const post of Object.values(store.getState().posts)) {
      for (const item of getMediaItems({media: post.attachments.media})) {
        if (item.kind !== 'gif') states.push(item.upload.state)
      }
    }
  })
  return {store, states}
}

type Store = ReturnType<typeof makeStore>['store']

function postIds(store: Store) {
  return Object.keys(store.getState().posts)
}

function imagesOf(store: Store, postId: string): PostMediaImage[] {
  const media = store.getState().posts[postId].attachments.media
  if (media?.state !== 'resolved' || media.kind !== 'images') return []
  return media.items
}

function allImages(store: Store) {
  return postIds(store).flatMap(id => imagesOf(store, id))
}

function imageInitial(uri: string) {
  return {uri, ...known, mimeType: 'image/jpeg'}
}

function addImage(store: Store, postId: string, uri: string) {
  return store.actions.addMedia(postId, [
    {kind: 'image', ...imageInitial(uri)},
  ])!.addedMediaIds[0]
}

describe('image compression limit', () => {
  test('images across posts and initial state compress one at a time', async () => {
    const fakes = createImageFakes()
    const {store, states} = makeStore({
      fakes,
      limit: createConcurrencyLimit({max: 1}),
      initialState: {
        posts: [
          {
            attachments: {
              media: {
                kind: 'images',
                items: [
                  imageInitial('file:///a.jpg'),
                  imageInitial('file:///b.jpg'),
                ],
              },
            },
          },
          {
            attachments: {
              media: {kind: 'images', items: [imageInitial('file:///c.jpg')]},
            },
          },
        ],
      },
    })
    const [, second] = postIds(store)
    addImage(store, second, 'file:///d.jpg')
    await flush()
    expect(fakes.compressedUris()).toEqual(['file:///a.jpg'])

    for (const uri of ['a', 'b', 'c', 'd']) {
      const next = fakes.compressions.find(c => c.uri === `file:///${uri}.jpg`)
      if (!next) throw new Error(`expected ${uri} to have started`)
      next.gate.resolve(compressed(`file:///${uri}-out.jpg`))
      await flush()
    }

    expect(fakes.compressedUris()).toEqual([
      'file:///a.jpg',
      'file:///b.jpg',
      'file:///c.jpg',
      'file:///d.jpg',
    ])
    expect(fakes.peak()).toBe(1)
    expect(states).not.toContain('failed')
    store.destroy()
  })

  test('a slow upload does not block the next compression', async () => {
    const fakes = createImageFakes()
    const {store} = makeStore({fakes, limit: createConcurrencyLimit({max: 1})})
    const [root] = postIds(store)
    addImage(store, root, 'file:///a.jpg')
    addImage(store, root, 'file:///b.jpg')
    await flush()

    fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
    await flush()

    expect(fakes.uploads.map(u => u.path)).toEqual(['file:///a-out.jpg'])
    expect(fakes.compressedUris()).toEqual(['file:///a.jpg', 'file:///b.jpg'])
    store.destroy()
  })

  test('attachment order follows the items, not completion order', async () => {
    const fakes = createImageFakes()
    const {store} = makeStore({fakes, limit: createConcurrencyLimit({max: 1})})
    const [root] = postIds(store)
    addImage(store, root, 'file:///a.jpg')
    addImage(store, root, 'file:///b.jpg')
    await flush()
    fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
    await flush()
    fakes.compressions[1].gate.resolve(compressed('file:///b-out.jpg'))
    await flush()

    /* b finishes uploading first. */
    fakes.uploads[1].gate.resolve({blob: blob('b')})
    await flush()
    fakes.uploads[0].gate.resolve({blob: blob('a')})
    await flush()

    expect(
      imagesOf(store, root).map(i => [i.uri, i.upload.state === 'uploaded']),
    ).toEqual([
      ['file:///a.jpg', true],
      ['file:///b.jpg', true],
    ])
    store.destroy()
  })

  test('an item without dimensions reads them inside the guarded phase', async () => {
    const fakes = createImageFakes()
    const {store} = makeStore({fakes, limit: createConcurrencyLimit({max: 1})})
    const [root] = postIds(store)
    store.actions.addMedia(root, [
      {kind: 'image', uri: 'file:///pasted-1.jpg'},
      {kind: 'image', uri: 'file:///pasted-2.jpg'},
    ])
    await flush()
    expect(fakes.dimensionReads.map(r => r.uri)).toEqual([
      'file:///pasted-1.jpg',
    ])

    fakes.dimensionReads[0].gate.resolve(known)
    await flush()
    expect(fakes.dimensionReads).toHaveLength(1)
    expect(fakes.compressedUris()).toEqual(['file:///pasted-1.jpg'])

    fakes.compressions[0].gate.resolve(compressed('file:///one-out.jpg'))
    await flush()
    expect(fakes.dimensionReads.map(r => r.uri)).toEqual([
      'file:///pasted-1.jpg',
      'file:///pasted-2.jpg',
    ])
    expect(fakes.peak()).toBe(1)
    store.destroy()
  })

  describe('cancellation', () => {
    test('removing a queued image never calls its compressor', async () => {
      const fakes = createImageFakes()
      const {store, states} = makeStore({
        fakes,
        limit: createConcurrencyLimit({max: 1}),
      })
      const [root] = postIds(store)
      addImage(store, root, 'file:///a.jpg')
      const queued = addImage(store, root, 'file:///b.jpg')
      addImage(store, root, 'file:///c.jpg')
      await flush()

      store.actions.removeMediaItem(root, queued)
      fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
      await flush()

      expect(fakes.compressedUris()).toEqual(['file:///a.jpg', 'file:///c.jpg'])
      expect(states).not.toContain('failed')
      store.destroy()
    })

    test('removing an in-flight image holds the slot until it settles and ignores its result', async () => {
      const fakes = createImageFakes()
      const {store, states} = makeStore({
        fakes,
        limit: createConcurrencyLimit({max: 1}),
      })
      const [root] = postIds(store)
      const running = addImage(store, root, 'file:///a.jpg')
      addImage(store, root, 'file:///b.jpg')
      await flush()

      store.actions.removeMediaItem(root, running)
      await flush()
      expect(fakes.compressedUris()).toEqual(['file:///a.jpg'])

      fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
      await flush()

      expect(fakes.compressedUris()).toEqual(['file:///a.jpg', 'file:///b.jpg'])
      expect(fakes.uploads).toHaveLength(0)
      expect(imagesOf(store, root).map(i => i.uri)).toEqual(['file:///b.jpg'])
      expect(states).not.toContain('failed')
      store.destroy()
    })

    test('overlapping stores share the cap while a destroyed store finishes', async () => {
      const fakes = createImageFakes()
      const limit = createConcurrencyLimit({max: 1})
      const first = makeStore({fakes, limit})
      const second = makeStore({fakes, limit})
      addImage(first.store, postIds(first.store)[0], 'file:///a.jpg')
      addImage(second.store, postIds(second.store)[0], 'file:///b.jpg')
      await flush()
      expect(fakes.compressedUris()).toEqual(['file:///a.jpg'])

      first.store.destroy()
      await flush()
      expect(fakes.compressedUris()).toEqual(['file:///a.jpg'])

      fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
      await flush()

      expect(fakes.compressedUris()).toEqual(['file:///a.jpg', 'file:///b.jpg'])
      expect(fakes.uploads).toHaveLength(0)
      expect(allImages(first.store).map(i => i.prepared)).toEqual([undefined])
      expect(fakes.peak()).toBe(1)
      second.store.destroy()
    })
  })

  describe('replaceImageSource', () => {
    const crop = {uri: 'file:///crop.jpg', ...known}

    test('replacing an in-flight image queues the new attempt behind the old compression', async () => {
      const fakes = createImageFakes()
      const {store, states} = makeStore({
        fakes,
        limit: createConcurrencyLimit({max: 1}),
      })
      const [root] = postIds(store)
      const id = addImage(store, root, 'file:///a.jpg')
      await flush()

      store.actions.replaceImageSource(root, id, crop)
      await flush()
      expect(fakes.compressedUris()).toEqual(['file:///a.jpg'])

      fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
      await flush()

      expect(fakes.compressedUris()).toEqual(['file:///a.jpg', crop.uri])
      expect(imagesOf(store, root)[0].prepared).toBeUndefined()

      fakes.compressions[1].gate.resolve(compressed('file:///crop-out.jpg'))
      await flush()
      expect(imagesOf(store, root)[0].prepared).toMatchObject({width: 200})
      expect(fakes.uploads.map(u => u.path)).toEqual(['file:///crop-out.jpg'])
      expect(states).not.toContain('failed')
      store.destroy()
    })

    test('replacing a queued image never compresses its old source', async () => {
      const fakes = createImageFakes()
      const {store} = makeStore({
        fakes,
        limit: createConcurrencyLimit({max: 1}),
      })
      const [root] = postIds(store)
      addImage(store, root, 'file:///a.jpg')
      const queued = addImage(store, root, 'file:///b.jpg')
      await flush()

      store.actions.replaceImageSource(root, queued, crop)
      fakes.compressions[0].gate.resolve(compressed('file:///a-out.jpg'))
      await flush()

      expect(fakes.compressedUris()).toEqual(['file:///a.jpg', crop.uri])
      store.destroy()
    })
  })

  test('a failed compression frees the slot and its retry goes back through the limiter', async () => {
    const fakes = createImageFakes()
    const {store} = makeStore({fakes, limit: createConcurrencyLimit({max: 1})})
    const [root] = postIds(store)
    const failing = addImage(store, root, 'file:///a.jpg')
    addImage(store, root, 'file:///b.jpg')
    await flush()

    fakes.compressions[0].gate.reject(new Error('boom'))
    await flush()
    expect(fakes.compressedUris()).toEqual(['file:///a.jpg', 'file:///b.jpg'])

    const item = imagesOf(store, root).find(i => i.id === failing)!
    expect(item.upload.state).toBe('failed')
    store.actions.retryMediaUpload(root, failing)
    await flush()
    /* b still holds the slot, so the retry waits for it. */
    expect(fakes.compressedUris()).toHaveLength(2)

    fakes.compressions[1].gate.resolve(compressed('file:///b-out.jpg'))
    await flush()
    expect(fakes.compressedUris()).toEqual([
      'file:///a.jpg',
      'file:///b.jpg',
      'file:///a.jpg',
    ])
    fakes.compressions[2].gate.resolve(compressed('file:///a-out.jpg'))
    await flush()
    expect(fakes.uploads.map(u => u.path)).toEqual([
      'file:///b-out.jpg',
      'file:///a-out.jpg',
    ])
    expect(fakes.peak()).toBe(1)
    store.destroy()
  })
})
