import {useCameraPermissions} from 'expo-camera'
import {renderHook} from '@testing-library/react-native'

import {
  useCameraPermission,
  usePhotoLibraryPermission,
  useVideoLibraryPermission,
} from '#/lib/hooks/usePermissions'
import {usePermissions as useMediaLibraryPermissions} from '#/lib/media/media-library'
import {Alert} from '#/view/com/util/Alert'

jest.mock('expo-camera', () => ({useCameraPermissions: jest.fn()}))
jest.mock('#/lib/media/media-library', () => ({usePermissions: jest.fn()}))
jest.mock('#/view/com/util/Alert', () => ({Alert: {alert: jest.fn()}}))
jest.mock('#/env', () => ({IS_WEB: false}))

type Response = {
  status: 'granted' | 'denied' | 'undetermined'
  granted: boolean
  canAskAgain: boolean
}

const undetermined: Response = {
  status: 'undetermined',
  granted: false,
  canAskAgain: true,
}
const blocked: Response = {status: 'denied', granted: false, canAskAgain: false}
const deniedOnce: Response = {
  status: 'denied',
  granted: false,
  canAskAgain: true,
}
const granted: Response = {status: 'granted', granted: true, canAskAgain: true}

const cases = [
  {
    name: 'camera',
    mockHook: jest.mocked(useCameraPermissions),
    request: () =>
      renderHook(() =>
        useCameraPermission(),
      ).result.current.requestCameraAccessIfNeeded(),
  },
  {
    name: 'photo library',
    mockHook: jest.mocked(useMediaLibraryPermissions),
    request: () =>
      renderHook(() =>
        usePhotoLibraryPermission(),
      ).result.current.requestPhotoAccessIfNeeded(),
  },
  {
    name: 'video library',
    mockHook: jest.mocked(useMediaLibraryPermissions),
    request: () =>
      renderHook(() =>
        useVideoLibraryPermission(),
      ).result.current.requestVideoAccessIfNeeded(),
  },
]

/** Presses Cancel on every alert shown, so the next test can show one. */
function closeAlerts() {
  for (const [, , buttons] of jest.mocked(Alert.alert).mock.calls) {
    buttons?.find(button => button.style === 'cancel')?.onPress?.()
  }
}

function mockPermission(
  mockHook: jest.Mock,
  current: Response | null,
  afterRequest: Response,
) {
  const requestPermission = jest.fn().mockResolvedValue(afterRequest)
  mockHook.mockReturnValue([current, requestPermission, jest.fn()])
  return requestPermission
}

describe.each(cases)('$name permission', ({mockHook, request}) => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    closeAlerts()
  })

  it.each([
    ['not loaded yet', null],
    ['reported as undetermined', undetermined],
  ])(
    'shows the alert on the first attempt when %s but blocked',
    async (_, current) => {
      const requestPermission = mockPermission(
        mockHook as jest.Mock,
        current,
        blocked,
      )

      await expect(request()).resolves.toBe(false)
      expect(requestPermission).toHaveBeenCalledTimes(1)
      expect(Alert.alert).toHaveBeenCalledTimes(1)
    },
  )

  it('does not show the alert when the user can still be asked', async () => {
    mockPermission(mockHook as jest.Mock, undetermined, deniedOnce)

    await expect(request()).resolves.toBe(false)
    expect(Alert.alert).not.toHaveBeenCalled()
  })

  it('does not show the alert when the request is granted', async () => {
    mockPermission(mockHook as jest.Mock, undetermined, granted)

    await expect(request()).resolves.toBe(true)
    expect(Alert.alert).not.toHaveBeenCalled()
  })

  it('shows the alert without requesting when already blocked', async () => {
    const requestPermission = mockPermission(
      mockHook as jest.Mock,
      blocked,
      blocked,
    )

    await expect(request()).resolves.toBe(false)
    expect(requestPermission).not.toHaveBeenCalled()
    expect(Alert.alert).toHaveBeenCalledTimes(1)
  })
})

describe('photo and video requested together', () => {
  beforeEach(() => {
    jest.clearAllMocks()
  })

  afterEach(() => {
    closeAlerts()
  })

  it('shows one alert when both are blocked', async () => {
    mockPermission(
      jest.mocked(useMediaLibraryPermissions),
      undetermined,
      blocked,
    )
    const photo = renderHook(() => usePhotoLibraryPermission()).result.current
    const video = renderHook(() => useVideoLibraryPermission()).result.current

    await expect(
      Promise.all([
        photo.requestPhotoAccessIfNeeded(),
        video.requestVideoAccessIfNeeded(),
      ]),
    ).resolves.toEqual([false, false])
    expect(Alert.alert).toHaveBeenCalledTimes(1)
  })

  it('shows the alert again once the first one is closed', async () => {
    mockPermission(jest.mocked(useMediaLibraryPermissions), blocked, blocked)
    const photo = renderHook(() => usePhotoLibraryPermission()).result.current

    await photo.requestPhotoAccessIfNeeded()
    closeAlerts()
    await photo.requestPhotoAccessIfNeeded()
    expect(Alert.alert).toHaveBeenCalledTimes(2)
  })
})
