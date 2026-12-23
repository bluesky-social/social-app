import {describe, expect, it} from '@jest/globals'

import {redactError, redactErrorMessage} from '#/lib/media/redactError'

const REJECTED =
  "Call to function 'ExponentImagePicker.launchImageLibraryAsync' has been rejected."

describe('redactErrorMessage', () => {
  it('leaves messages without identifiers alone', () => {
    const messages = [
      'FailedCreatingUIImage: undefined reason (at ExpoImagePicker/MediaHandler.swift:189)',
      `${REJECTED}\n→ Caused by: java.io.IOException: Couldn't create directory '/data/user/0/xyz.blueskyweb.app/cache/ImagePicker'`,
    ]
    for (const message of messages) {
      expect(redactErrorMessage(message)).toBe(message)
    }
  })

  it('keeps app cache paths but redacts UUIDs', () => {
    expect(
      redactErrorMessage(
        `${REJECTED}\n→ Caused by: Failed to extract metadata from video file 'file:///data/user/0/xyz.blueskyweb.app/cache/ImagePicker/f177b23b-96f2-4197-a928-cf3107234cb4.mp4'`,
      ),
    ).toBe(
      `${REJECTED}\n→ Caused by: Failed to extract metadata from video file 'file:///data/user/0/xyz.blueskyweb.app/cache/ImagePicker/<uuid>.mp4'`,
    )
  })

  it('redacts user file names inside the iOS app container', () => {
    expect(
      redactErrorMessage(
        "Failed to read 'file:///private/var/mobile/Containers/Data/Application/0B2A4C6E-1234-4ABC-9DEF-0123456789AB/tmp/NSIRD_x/My Secret.jpeg'",
      ),
    ).toBe(
      "Failed to read 'file:///private/var/mobile/Containers/Data/Application/<uuid>/tmp/NSIRD_x/<file>.jpeg'",
    )
  })

  it('redacts paths outside the app sandbox', () => {
    expect(
      redactErrorMessage(
        'java.lang.IllegalArgumentException: /storage/emulated/0/DCIM/Camera/IMG_2026.jpg does not exist',
      ),
    ).toBe('java.lang.IllegalArgumentException: <external>.jpg does not exist')
  })

  it('redacts UUIDs in web blob URLs', () => {
    expect(
      redactErrorMessage(
        'Failed to read blob:https://bsky.app/0b2a4c6e-1234-4abc-9def-0123456789ab',
      ),
    ).toBe('Failed to read blob:https://bsky.app/<uuid>')
  })

  it('redacts quoted paths containing apostrophes', () => {
    expect(
      redactErrorMessage(
        `Failed to open "/storage/emulated/0/Pictures/Alice's photo.jpg" and '/storage/emulated/0/Pictures/Bob's photo.png'`,
      ),
    ).toBe(`Failed to open "<external>.jpg" and '<external>.png'`)
  })

  it('leaves trailing punctuation out of unquoted paths', () => {
    expect(
      redactErrorMessage(
        'java.io.FileNotFoundException: /data/user/0/xyz.blueskyweb.app/cache/private.mp4: open failed: ENOENT',
      ),
    ).toBe(
      'java.io.FileNotFoundException: /data/user/0/xyz.blueskyweb.app/cache/<file>.mp4: open failed: ENOENT',
    )
  })

  it('only treats known app storage roots as the sandbox', () => {
    expect(
      redactErrorMessage(
        "Failed '/storage/emulated/0/Private/xyz.blueskyweb.app/Camera/IMG.jpg' and '/storage/emulated/0/Android/data/xyz.blueskyweb.app/cache/f177b23b-96f2-4197-a928-cf3107234cb4-Secret.mp4'",
      ),
    ).toBe(
      "Failed '<external>.jpg' and '/storage/emulated/0/Android/data/xyz.blueskyweb.app/cache/<file>.mp4'",
    )
  })

  it('keeps only the authority of content URIs', () => {
    expect(
      redactErrorMessage(
        "Failed to open content://com.google.android.apps.photos.contentprovider/-1/1/content%3A%2F%2Fmedia%2Fexternal/ORIGINAL/NONE/123 and content://10@media/primary%3AAlice's%20photo.jpg",
      ),
    ).toBe(
      'Failed to open content://com.google.android.apps.photos.contentprovider/<redacted> and content://media/<redacted>',
    )
  })
})

describe('redactError', () => {
  it('redacts the message in place, keeping the error and its frames', () => {
    const message =
      'FailedToReadImageException: /storage/emulated/0/Pictures/secret.png'
    const error = Object.assign(new Error(message), {code: 'ERR_TEST'})
    const frames = error.stack!.slice(error.stack!.indexOf('\n'))

    const result = redactError(error)

    expect(result).toBe(error)
    expect(error.message).toBe('FailedToReadImageException: <external>.png')
    expect(error.stack).not.toContain('secret')
    expect(error.stack!.endsWith(frames)).toBe(true)
    expect(error.code).toBe('ERR_TEST')
  })
})
