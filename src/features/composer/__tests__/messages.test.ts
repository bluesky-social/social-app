import {describe, expect, test} from '@jest/globals'
import {setupI18n} from '@lingui/core'

import {getUploadFailureMessage} from '#/features/composer/messages'

/* A real Lingui runtime with an empty catalog, so the `msg` descriptors resolve. */
const i18n = setupI18n({locale: 'en', messages: {en: {}}})

describe('getUploadFailureMessage', () => {
  test('a limit failure shows the server detail, or its own copy without one', () => {
    const fallback = getUploadFailureMessage({
      failure: {code: 'video-upload-limit'},
      i18n,
    })

    expect(fallback).not.toBe('')
    expect(
      getUploadFailureMessage({
        failure: {code: 'video-upload-limit', detail: 'Come back tomorrow.'},
        i18n,
      }),
    ).toBe('Come back tomorrow.')
  })

  test('video service messages and failure codes map to their own copy', () => {
    expect(
      getUploadFailureMessage({
        failure: {
          code: 'video-upload-limit',
          detail: 'User has exceeded daily upload videos limit',
        },
        i18n,
      }),
    ).toBe(
      "You've reached your daily limit for video uploads (too many videos)",
    )
    expect(
      getUploadFailureMessage({
        failure: {
          code: 'video-failed',
          detail: 'Confirm your email address to upload videos',
        },
        i18n,
      }),
    ).toBe('Please confirm your email address to upload videos.')
    expect(
      getUploadFailureMessage({
        failure: {code: 'video-rejected', detail: 'bad_aspect_ratio'},
        i18n,
      }),
    ).toBe('The selected video has an unsupported aspect ratio.')
    expect(
      getUploadFailureMessage({
        failure: {
          code: 'video-processing-failed',
          detail: 'boom',
          failureCode: 'pds_upload_unsupported_blob_size',
        },
        i18n,
      }),
    ).toBe(
      'Your hosting provider does not support videos this large. Please try again with a smaller file.',
    )
  })

  test('unrecognized video failure text is not shown', () => {
    expect(
      getUploadFailureMessage({
        failure: {code: 'video-failed', detail: 'private'},
        i18n,
      }),
    ).toBe(getUploadFailureMessage({failure: {code: 'video-failed'}, i18n}))
  })

  test('detail is ignored for codes that have their own copy', () => {
    expect(
      getUploadFailureMessage({
        failure: {code: 'network', detail: 'private'},
        i18n,
      }),
    ).toBe(getUploadFailureMessage({failure: {code: 'network'}, i18n}))
  })
})
