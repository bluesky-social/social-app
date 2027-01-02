import {type ImagePickerAsset} from 'expo-image-picker'

import {openUnifiedPicker as openExpoPicker} from '#/lib/media/picker.shared'
import {openUnifiedPicker} from '#/lib/media/picker.web'
import {readVideoMetadata} from '#/lib/media/video/readVideoMetadata'

jest.mock('#/lib/media/picker.shared', () => ({openUnifiedPicker: jest.fn()}))
jest.mock('#/lib/media/video/readVideoMetadata', () => ({
  readVideoMetadata: jest.fn(),
}))

const video: ImagePickerAsset = {
  type: 'video',
  file: new File([], 'example.mp4', {type: 'video/mp4'}),
  uri: 'blob:example',
  mimeType: 'video/mp4',
  width: 0,
  height: 0,
  duration: 0,
}

beforeEach(() => jest.resetAllMocks())

it('recovers the original video when Expo cannot read playback metadata', async () => {
  jest
    .mocked(openExpoPicker)
    .mockResolvedValue({canceled: false, assets: [video]})
  const metadata = {width: 320, height: 180, duration: 2.5}
  jest.mocked(readVideoMetadata).mockResolvedValue(metadata)

  await expect(
    openUnifiedPicker({selectionCountRemaining: 4}),
  ).resolves.toEqual({
    canceled: false,
    assets: [{...video, ...metadata}],
  })
})

it('leaves a file with an unreadable container for the normal validation error', async () => {
  const selection = {canceled: false as const, assets: [video]}
  jest.mocked(openExpoPicker).mockResolvedValue(selection)
  jest.mocked(readVideoMetadata).mockRejectedValue(new Error('Unreadable'))

  await expect(
    openUnifiedPicker({selectionCountRemaining: 4}),
  ).resolves.toEqual(selection)
})
