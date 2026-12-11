import {Image} from 'expo-image'

import {sampleImageEdgeColor, sampleImageMainColor} from '../sample'

jest.mock('expo-image', () => ({
  Image: {loadAsync: jest.fn(), generateBlurhashAsync: jest.fn()},
}))

const loadAsync = jest.mocked(Image.loadAsync)
const generateBlurhashAsync = jest.mocked(Image.generateBlurhashAsync)
const release = jest.fn()
const ref = {release} as unknown as Awaited<ReturnType<typeof Image.loadAsync>>

beforeEach(() => {
  jest.clearAllMocks()
  loadAsync.mockResolvedValue(ref)
})

it('encodes a small copy of the image, not the full-size URL', async () => {
  generateBlurhashAsync.mockResolvedValue('j00000000000000')
  await sampleImageEdgeColor('https://example.com/banner.jpg')

  expect(loadAsync).toHaveBeenCalledWith('https://example.com/banner.jpg', {
    maxWidth: 128,
    maxHeight: 128,
  })
  expect(generateBlurhashAsync).toHaveBeenCalledWith(ref, [1, 6])
  expect(release).toHaveBeenCalledTimes(1)
})

it('releases the native image when encoding fails', async () => {
  generateBlurhashAsync.mockRejectedValue(new Error('failed'))

  await expect(
    sampleImageMainColor('https://example.com/logo.png'),
  ).rejects.toThrow('failed')
  expect(generateBlurhashAsync).toHaveBeenCalledWith(ref, [6, 6])
  expect(release).toHaveBeenCalledTimes(1)
})
