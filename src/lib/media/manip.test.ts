import {afterEach, beforeEach, describe, expect, it, jest} from '@jest/globals'

import {saveFileToMediaLibrary} from './manip'
import {Album, Asset} from './media-library'

const mockEnv = {
  IS_ANDROID: true,
  IS_IOS: false,
}

jest.mock('#/env', () => ({
  get IS_ANDROID() {
    return mockEnv.IS_ANDROID
  },
  get IS_IOS() {
    return mockEnv.IS_IOS
  },
}))

jest.mock('#/logger', () => ({
  logger: {
    info: jest.fn(),
    error: jest.fn(),
  },
}))

jest.mock('./media-library', () => ({
  Album: {
    get: jest.fn(),
    create: jest.fn(),
  },
  Asset: {
    create: jest.fn(),
  },
}))

const IMAGE_PATH = 'file:///data/user/0/xyz.blueskyweb.app/cache/qr-card.png'

describe('saveFileToMediaLibrary', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    mockEnv.IS_ANDROID = true
    mockEnv.IS_IOS = false
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('saves directly into the existing Bluesky album on Android', async () => {
    const existingAlbum = {id: 'album-bluesky'} as unknown as Album
    jest.mocked(Album.get).mockResolvedValueOnce(existingAlbum)
    jest.mocked(Asset.create).mockResolvedValueOnce({} as Asset)

    await saveFileToMediaLibrary(IMAGE_PATH)

    expect(Album.get).toHaveBeenCalledWith('Bluesky')
    expect(Asset.create).toHaveBeenCalledWith(IMAGE_PATH, existingAlbum)
    expect(Album.create).not.toHaveBeenCalled()
  })

  it('creates the Bluesky album with the image when the album does not exist on Android', async () => {
    jest.mocked(Album.get).mockResolvedValueOnce(null)
    jest.mocked(Album.create).mockResolvedValueOnce({} as Album)

    await saveFileToMediaLibrary(IMAGE_PATH)

    expect(Album.get).toHaveBeenCalledWith('Bluesky')
    expect(Album.create).toHaveBeenCalledWith('Bluesky', [IMAGE_PATH])
    expect(Asset.create).not.toHaveBeenCalled()
  })

  it('falls back to creating the Bluesky album when Album.get rejects on Android', async () => {
    jest.mocked(Album.get).mockRejectedValueOnce(new Error('Permission denied'))
    jest.mocked(Album.create).mockResolvedValueOnce({} as Album)

    await saveFileToMediaLibrary(IMAGE_PATH)

    expect(Album.create).toHaveBeenCalledWith('Bluesky', [IMAGE_PATH])
    expect(Asset.create).not.toHaveBeenCalled()
  })

  it('falls back to a fresh Bluesky album and then default media directory when Android album writes fail', async () => {
    const existingAlbum = {id: 'album-bluesky'} as unknown as Album
    jest.mocked(Album.get).mockResolvedValueOnce(existingAlbum)
    jest
      .mocked(Asset.create)
      .mockRejectedValueOnce(new Error('No write access to album'))
      .mockResolvedValueOnce({} as Asset)
    jest
      .mocked(Album.create)
      .mockRejectedValueOnce(new Error('Album creation failed'))

    await saveFileToMediaLibrary(IMAGE_PATH)

    expect(Asset.create).toHaveBeenNthCalledWith(1, IMAGE_PATH, existingAlbum)
    expect(Album.create).toHaveBeenCalledWith('Bluesky', [IMAGE_PATH])
    expect(Asset.create).toHaveBeenNthCalledWith(2, IMAGE_PATH)
  })

  it('falls back to default media directory if creating a new Bluesky album fails on Android', async () => {
    jest.mocked(Album.get).mockResolvedValueOnce(null)
    jest
      .mocked(Album.create)
      .mockRejectedValueOnce(new Error('Album creation failed'))
    jest.mocked(Asset.create).mockResolvedValueOnce({} as Asset)

    await saveFileToMediaLibrary(IMAGE_PATH)

    expect(Album.create).toHaveBeenCalledWith('Bluesky', [IMAGE_PATH])
    expect(Asset.create).toHaveBeenCalledWith(IMAGE_PATH)
  })

  it('uses Asset.create directly on iOS without querying or creating albums', async () => {
    mockEnv.IS_ANDROID = false
    mockEnv.IS_IOS = true
    jest.mocked(Asset.create).mockResolvedValueOnce({} as Asset)

    await saveFileToMediaLibrary(IMAGE_PATH)

    expect(Asset.create).toHaveBeenCalledWith(IMAGE_PATH)
    expect(Album.get).not.toHaveBeenCalled()
    expect(Album.create).not.toHaveBeenCalled()
  })
})
