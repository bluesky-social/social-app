import {Linking} from 'react-native'
import {useCameraPermissions as useExpoCameraPermissions} from 'expo-camera'
import {useLingui} from '@lingui/react/macro'

import {usePermissions as useMediaLibraryPermissions} from '#/lib/media/media-library'
import * as Alert from '#/components/Alert'
import {IS_WEB} from '#/env'

function usePermissionAlert() {
  const {t: l} = useLingui()

  return (permission: 'camera' | 'photo library' | 'video library') => {
    const message = {
      camera: l`Bluesky does not have permission to access your camera.`,
      'photo library': l`Bluesky does not have permission to access your photo library.`,
      'video library': l`Bluesky does not have permission to access your video library.`,
    }[permission]

    Alert.show({
      title: l`Permission needed`,
      message,
      cancel: {label: l`Cancel`},
      confirm: {
        label: l`Open Settings`,
        onPress: () => void Linking.openSettings(),
      },
    })
  }
}

export function usePhotoLibraryPermission() {
  const openPermissionAlert = usePermissionAlert()
  const [res, requestPermission] = useMediaLibraryPermissions({
    granularPermissions: ['photo'],
  })
  const requestPhotoAccessIfNeeded = async () => {
    // On the, we use <input type="file"> to produce a filepicker
    // This does not need any permission granting.
    if (IS_WEB) {
      return true
    }

    if (res?.granted) {
      return true
    } else if (!res || res.status === 'undetermined' || res?.canAskAgain) {
      const {canAskAgain, granted, status} = await requestPermission()

      if (!canAskAgain && status === 'undetermined') {
        openPermissionAlert('photo library')
      }

      return granted
    } else {
      openPermissionAlert('photo library')
      return false
    }
  }
  return {requestPhotoAccessIfNeeded}
}

export function useVideoLibraryPermission() {
  const openPermissionAlert = usePermissionAlert()
  const [res, requestPermission] = useMediaLibraryPermissions({
    granularPermissions: ['video'],
  })
  const requestVideoAccessIfNeeded = async () => {
    // On the, we use <input type="file"> to produce a filepicker
    // This does not need any permission granting.
    if (IS_WEB) {
      return true
    }

    if (res?.granted) {
      return true
    } else if (!res || res.status === 'undetermined' || res?.canAskAgain) {
      const {canAskAgain, granted, status} = await requestPermission()

      if (!canAskAgain && status === 'undetermined') {
        openPermissionAlert('video library')
      }

      return granted
    } else {
      openPermissionAlert('video library')
      return false
    }
  }
  return {requestVideoAccessIfNeeded}
}

export function useCameraPermission() {
  const openPermissionAlert = usePermissionAlert()
  const [res, requestPermission] = useExpoCameraPermissions()

  const requestCameraAccessIfNeeded = async () => {
    if (res?.granted) {
      return true
    } else if (!res || res?.status === 'undetermined' || res?.canAskAgain) {
      const updatedRes = await requestPermission()
      return updatedRes?.granted
    } else {
      openPermissionAlert('camera')
      return false
    }
  }

  return {requestCameraAccessIfNeeded}
}
