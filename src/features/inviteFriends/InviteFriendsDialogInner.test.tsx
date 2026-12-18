import {type ReactNode, type RefObject} from 'react'
import {PermissionStatus} from 'expo'
import {beforeEach, describe, expect, it, jest} from '@jest/globals'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, waitFor} from '@testing-library/react-native'

import {saveFileToMediaLibrary} from '#/lib/media/manip'
import {requestPermissionsAsync} from '#/lib/media/media-library'
import {type DialogControlProps} from '#/components/Dialog'
import * as Toast from '#/components/Toast'
import {InviteFriendsDialogInner} from './InviteFriendsDialogInner'

const mockCapture = jest.fn<() => Promise<string>>()

jest.mock('expo', () => ({
  PermissionStatus: {GRANTED: 'granted', DENIED: 'denied'},
}))
jest.mock('#/env', () => ({IS_NATIVE: true, IS_ANDROID: true, IS_IOS: false}))
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: jest.fn()}),
}))
jest.mock('expo-clipboard', () => ({setStringAsync: jest.fn()}))
jest.mock('#/lib/media/media-library', () => ({
  requestPermissionsAsync: jest.fn(),
}))
jest.mock('#/lib/media/manip', () => ({saveFileToMediaLibrary: jest.fn()}))
jest.mock('#/lib/sharing', () => ({shareUrl: jest.fn()}))
jest.mock('#/logger', () => ({logger: {error: jest.fn(), info: jest.fn()}}))
jest.mock('#/analytics', () => ({useAnalytics: () => ({metric: jest.fn()})}))
jest.mock('#/state/session', () => ({
  useSession: () => ({currentAccount: {did: 'did:plc:alice'}}),
}))
jest.mock('#/state/queries/profile', () => ({
  useProfileQuery: () => ({
    data: {handle: 'alice.bsky.social', avatar: undefined},
    isLoading: false,
    error: null,
    refetch: jest.fn(),
  }),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    name: 'light',
    palette: {
      contrast_50: '#f5f5f5',
      contrast_975: '#000',
      primary_500: '#08f',
    },
    atoms: {text_contrast_medium: {color: '#666'}},
  }),
}))
jest.mock('#/components/Dialog', () => {
  const {Text, View} = require('react-native')
  return {
    ScrollableInner: ({children}: {children: ReactNode}) => (
      <View>{children}</View>
    ),
    Header: ({children}: {children: ReactNode}) => <View>{children}</View>,
    HeaderText: ({children}: {children: ReactNode}) => <Text>{children}</Text>,
  }
})
jest.mock('#/components/Button', () => {
  const {Pressable, Text} = require('react-native')
  return {
    Button: ({
      children,
      onPress,
    }: {
      children: ReactNode
      onPress?: () => void
    }) => (
      <Pressable accessibilityRole="button" onPress={onPress}>
        {children}
      </Pressable>
    ),
    ButtonText: ({children}: {children: ReactNode}) => <Text>{children}</Text>,
  }
})
jest.mock('#/components/Divider', () => ({Divider: () => null}))
jest.mock('#/components/Error', () => ({Error: () => null}))
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/components/icons/ChainLink', () => ({
  ChainLink_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/Typography', () => {
  const {Text} = require('react-native')
  return {Text: ({children}: {children: ReactNode}) => <Text>{children}</Text>}
})
jest.mock('#/components/Toast', () => ({show: jest.fn()}))
jest.mock('./components/ThemePicker', () => ({ThemePicker: () => null}))
jest.mock('./components/ThemedQrCard', () => ({
  ThemedQrCard: ({
    captureRef,
  }: {
    captureRef: RefObject<{capture: typeof mockCapture} | null>
  }) => {
    captureRef.current = {capture: mockCapture}
    return null
  },
}))
jest.mock('./components/ActionButtons', () => {
  const {Pressable, Text} = require('react-native')
  return {
    ActionButtons: ({onDownload}: {onDownload: () => void}) => (
      <Pressable
        accessibilityRole="button"
        testID="download-qr-btn"
        onPress={onDownload}>
        <Text>Download</Text>
      </Pressable>
    ),
  }
})
jest.mock('./hooks/useInviteThemeKey', () => ({
  useInviteThemeKey: () => ['classic', jest.fn()],
}))

const i18n = setupI18n({locale: 'en', messages: {en: {}}})

function renderDialog() {
  const control: DialogControlProps = {
    id: 'invite-friends',
    ref: {current: null},
    open: jest.fn(),
    close: jest.fn(),
  }
  return render(
    <I18nProvider i18n={i18n}>
      <InviteFriendsDialogInner control={control} />
    </I18nProvider>,
  )
}

describe('InviteFriendsDialogInner download', () => {
  beforeEach(() => {
    jest.resetAllMocks()
    jest.mocked(requestPermissionsAsync).mockResolvedValue({
      granted: true,
      status: PermissionStatus.GRANTED,
      canAskAgain: true,
      expires: 'never',
    })
    jest.mocked(saveFileToMediaLibrary).mockResolvedValue(undefined)
  })

  it('saves captured QR image via saveFileToMediaLibrary with file:// prefix', async () => {
    mockCapture.mockResolvedValueOnce('/data/user/0/app/cache/qr.png')
    const {getByTestId} = renderDialog()

    fireEvent.press(getByTestId('download-qr-btn'))

    await waitFor(() => {
      expect(saveFileToMediaLibrary).toHaveBeenCalledWith(
        'file:///data/user/0/app/cache/qr.png',
      )
    })
    expect(requestPermissionsAsync).toHaveBeenCalledWith(true)
    expect(Toast.show).toHaveBeenCalledWith(
      'QR code saved to your camera roll!',
    )
  })

  it('does not double-prefix capture URIs that already start with file://', async () => {
    mockCapture.mockResolvedValueOnce('file:///data/user/0/app/cache/qr.png')
    const {getByTestId} = renderDialog()

    fireEvent.press(getByTestId('download-qr-btn'))

    await waitFor(() => {
      expect(saveFileToMediaLibrary).toHaveBeenCalledWith(
        'file:///data/user/0/app/cache/qr.png',
      )
    })
  })
})
