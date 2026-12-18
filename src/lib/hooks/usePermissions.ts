import {Linking} from 'react-native'
import {useCameraPermissions as useExpoCameraPermissions} from 'expo-camera'

import {usePermissions as useMediaLibraryPermissions} from '#/lib/media/media-library'
import {Alert} from '#/view/com/util/Alert'
import {IS_WEB} from '#/env'

/*
 * The composer requests photo and video access together, so without this a
 * single denial would show the alert twice in a row.
 */
let isPermissionAlertOpen = false

const openPermissionAlert = (perm: string) => {
  if (isPermissionAlertOpen) return
  isPermissionAlertOpen = true
  const onClose = () => {
    isPermissionAlertOpen = false
  }
  Alert.alert(
    'Permission needed',
    `Bluesky does not have permission to access your ${perm}.`,
    [
      {
        text: 'Cancel',
        style: 'cancel',
        onPress: onClose,
      },
      {
        text: 'Open Settings',
        onPress: () => {
          onClose()
          void Linking.openSettings()
        },
      },
    ],
    {onDismiss: onClose},
  )
}

export function usePhotoLibraryPermission() {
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
      const {canAskAgain, granted} = await requestPermission()

      if (!granted && !canAskAgain) {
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
      const {canAskAgain, granted} = await requestPermission()

      if (!granted && !canAskAgain) {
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
  const [res, requestPermission] = useExpoCameraPermissions()

  const requestCameraAccessIfNeeded = async () => {
    if (res?.granted) {
      return true
    } else if (!res || res?.status === 'undetermined' || res?.canAskAgain) {
      const {canAskAgain, granted} = await requestPermission()

      if (!granted && !canAskAgain) {
        openPermissionAlert('camera')
      }

      return granted
    } else {
      openPermissionAlert('camera')
      return false
    }
  }

  return {requestCameraAccessIfNeeded}
}
