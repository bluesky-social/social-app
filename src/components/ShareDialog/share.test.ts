import {Linking} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {AppLink, Share} from '@bsky.app/expo-bluesky-swiss-army'
import {beforeEach, describe, expect, it, jest} from '@jest/globals'

import {
  hasPasteFallback,
  needsPaste,
  openSharePlatform,
  OpenSharePlatformError,
} from './share'

let mockOS: 'ios' | 'android' | 'web' = 'ios'

jest.mock('#/env', () => ({
  get IS_IOS() {
    return mockOS === 'ios'
  },
  get IS_ANDROID() {
    return mockOS === 'android'
  },
}))

jest.mock('expo-clipboard', () => ({setUrlAsync: jest.fn()}))

jest.mock('@bsky.app/expo-bluesky-swiss-army', () => ({
  AppLink: {tryOpen: jest.fn()},
  Share: {getInstalledPackages: jest.fn(), shareTextToPackage: jest.fn()},
}))

const content = {
  url: 'https://bsky.app/profile/alice.test/post/3abc',
  title: 'Post by @alice.test on Bluesky',
}

describe('openSharePlatform', () => {
  let openURL: jest.SpiedFunction<typeof Linking.openURL>

  beforeEach(() => {
    jest.clearAllMocks()
    openURL = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true)
  })

  it('opens the share link on iOS', async () => {
    mockOS = 'ios'
    await expect(openSharePlatform('whatsapp', content)).resolves.toEqual({
      copiedLink: false,
    })
    expect(openURL).toHaveBeenCalledWith(
      `whatsapp://send?text=${encodeURIComponent(content.url)}`,
    )
  })

  it('copies the link and opens the app for copy-and-open apps', async () => {
    mockOS = 'ios'
    await expect(openSharePlatform('signal', content)).resolves.toEqual({
      copiedLink: true,
    })
    expect(Clipboard.setUrlAsync).toHaveBeenCalledWith(content.url)
    expect(openURL).toHaveBeenCalledWith('sgnl://')
  })

  it('copies the link and opens the app when asked to paste', async () => {
    mockOS = 'ios'
    await expect(
      openSharePlatform('messenger', content, {paste: true}),
    ).resolves.toEqual({copiedLink: true})
    expect(Clipboard.setUrlAsync).toHaveBeenCalledWith(content.url)
    expect(openURL).toHaveBeenCalledWith('fb-messenger://')
  })

  it('leaves the clipboard alone when a copy-and-open app is gone', async () => {
    mockOS = 'ios'
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false)
    await expect(openSharePlatform('signal', content)).rejects.toThrow(
      'not installed',
    )
    expect(Clipboard.setUrlAsync).not.toHaveBeenCalled()
    expect(openURL).not.toHaveBeenCalled()
  })

  it('sends to the installed package for direct share on Android', async () => {
    mockOS = 'android'
    jest
      .mocked(Share.getInstalledPackages)
      .mockResolvedValue(['com.whatsapp.w4b'])
    await openSharePlatform('whatsapp', content)
    expect(Share.shareTextToPackage).toHaveBeenCalledWith(
      content.url,
      'com.whatsapp.w4b',
    )
    expect(openURL).not.toHaveBeenCalled()
  })

  it('rejects direct share when the app is gone', async () => {
    mockOS = 'android'
    jest.mocked(Share.getInstalledPackages).mockResolvedValue([])
    await expect(openSharePlatform('signal', content)).rejects.toThrow(
      'not installed',
    )
  })

  it('opens Germ with the post link when it is installed', async () => {
    mockOS = 'ios'
    jest.mocked(AppLink.tryOpen).mockResolvedValue(true)
    await openSharePlatform('germ', content)
    expect(AppLink.tryOpen).toHaveBeenCalledWith(
      `https://germdm.app/s/#url=${encodeURIComponent(content.url)}`,
    )
    expect(openURL).not.toHaveBeenCalled()
  })

  it('opens the store page when Germ is not installed', async () => {
    mockOS = 'android'
    jest.mocked(AppLink.tryOpen).mockResolvedValue(false)
    await openSharePlatform('germ', content)
    expect(openURL).toHaveBeenCalledWith(
      'https://play.google.com/store/apps/details?id=com.germnetwork.germdm',
    )
  })

  it('opens the Germ link in the browser when there is no store app', async () => {
    mockOS = 'ios'
    jest.mocked(AppLink.tryOpen).mockResolvedValue(false)
    openURL.mockRejectedValueOnce(new Error('no handler'))
    await openSharePlatform('germ', content)
    expect(openURL).toHaveBeenLastCalledWith(
      `https://germdm.app/s/#url=${encodeURIComponent(content.url)}`,
    )
  })

  it('rejects platforms not supported on this OS', async () => {
    mockOS = 'web'
    await expect(openSharePlatform('whatsapp', content)).rejects.toThrow(
      'not supported',
    )
  })
})

describe('openSharePlatform errors', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(true)
    jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined)
  })

  async function getError(promise: Promise<unknown>) {
    const error = await promise.catch((e: unknown) => e)
    expect(error).toBeInstanceOf(OpenSharePlatformError)
    return error as OpenSharePlatformError
  }

  it('says the app is gone when its scheme no longer opens', async () => {
    mockOS = 'ios'
    jest.spyOn(Linking, 'canOpenURL').mockResolvedValue(false)
    const error = await getError(openSharePlatform('signal', content))
    expect(error.step).toBe('notInstalled')
  })

  it('says the check failed, not that the app is gone, when it throws', async () => {
    mockOS = 'ios'
    jest
      .spyOn(Linking, 'canOpenURL')
      .mockRejectedValueOnce(
        new Error(
          'Unable to open URL: sgnl://. Add sgnl to LSApplicationQueriesSchemes',
        ),
      )
    const error = await getError(openSharePlatform('signal', content))
    expect(error.step).toBe('checkInstalled')
    expect(Clipboard.setUrlAsync).not.toHaveBeenCalled()
  })

  it('says the check failed when listing packages throws on Android', async () => {
    mockOS = 'android'
    jest
      .mocked(Share.getInstalledPackages)
      .mockRejectedValueOnce(new Error('no module'))
    const error = await getError(openSharePlatform('signal', content))
    expect(error.step).toBe('checkInstalled')
  })

  it('says copying failed when the clipboard throws', async () => {
    mockOS = 'ios'
    jest.mocked(Clipboard.setUrlAsync).mockRejectedValueOnce(new Error('nope'))
    const error = await getError(openSharePlatform('signal', content))
    expect(error.step).toBe('clipboard')
    expect(error.message).toBe('nope')
  })

  it('says the OS refused, without the link it tried', async () => {
    mockOS = 'ios'
    const shareUrl = `whatsapp://send?text=${encodeURIComponent(content.url)}`
    jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(new Error(`Unable to open URL: ${shareUrl}`))
    const error = await getError(openSharePlatform('whatsapp', content))
    expect(error.step).toBe('openUrl')
    expect(error.message).toBe('Unable to open URL: whatsapp:<link>')
  })

  it('redacts the link when the OS repeats it decoded', async () => {
    mockOS = 'android'
    const shareUrl = `https://x.com/intent/post?text=${encodeURIComponent(content.url)}`
    jest
      .spyOn(Linking, 'openURL')
      .mockRejectedValueOnce(
        new Error(
          `Could not open URL '${shareUrl}': No Activity found to handle Intent { act=android.intent.action.VIEW dat=${decodeURIComponent(shareUrl)} }`,
        ),
      )
    const error = await getError(openSharePlatform('x', content))
    expect(error.step).toBe('openUrl')
    expect(error.message).not.toContain('bsky.app')
    expect(error.message).toBe(
      "Could not open URL 'https:<link>': No Activity found to handle Intent { act=android.intent.action.VIEW dat=https:<link> }",
    )
  })

  it('says sending failed when direct share throws on Android', async () => {
    mockOS = 'android'
    jest
      .mocked(Share.getInstalledPackages)
      .mockResolvedValueOnce(['org.thoughtcrime.securesms'])
    jest
      .mocked(Share.shareTextToPackage)
      .mockRejectedValueOnce(new Error('no activity'))
    const error = await getError(openSharePlatform('signal', content))
    expect(error.step).toBe('shareToPackage')
  })

  it('says the platform is unsupported on this OS', async () => {
    mockOS = 'web'
    const error = await getError(openSharePlatform('whatsapp', content))
    expect(error.step).toBe('unsupported')
  })
})

describe('needsPaste', () => {
  it('is true for copy-and-open apps on iOS only', () => {
    mockOS = 'ios'
    expect(needsPaste('signal')).toBe(true)
    expect(needsPaste('whatsapp')).toBe(false)
    mockOS = 'android'
    expect(needsPaste('signal')).toBe(false)
  })
})

describe('hasPasteFallback', () => {
  it('is true for apps with a paste fallback on iOS only', () => {
    mockOS = 'ios'
    expect(hasPasteFallback('messenger')).toBe(true)
    expect(hasPasteFallback('whatsapp')).toBe(false)
    mockOS = 'android'
    expect(hasPasteFallback('messenger')).toBe(false)
  })
})
