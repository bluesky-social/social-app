import {Keyboard, View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {
  useCameraPermission,
  usePhotoLibraryPermission,
  useVideoLibraryPermission,
} from '#/lib/hooks/usePermissions'
import {resolveAltFromMetadata} from '#/lib/media/image/altFromMetadata'
import {openCamera, openUnifiedPicker} from '#/lib/media/picker'
import {type ComposerOpts} from '#/state/shell/composer'
import {MAX_GALLERY_IMAGES} from '#/view/com/composer/state/composer'
import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import {useSheetWrapper} from '#/components/Dialog/sheet-wrapper'
import {Camera_Stroke2_Corner0_Rounded as CameraIcon} from '#/components/icons/Camera'
import {Image_Stroke2_Corner2_Rounded as ImageIcon} from '#/components/icons/Image'
import {useAnalytics} from '#/analytics'
import {IS_NATIVE} from '#/env'

export type ComposerPromptMediaOptions = Pick<
  ComposerOpts,
  'imageUris' | 'openGallery'
>

export function ComposerPromptMediaActions({
  onOpenComposer,
  onShortcutPress,
}: {
  onOpenComposer: (options: ComposerPromptMediaOptions) => void
  onShortcutPress?: (shortcut: 'camera' | 'gallery') => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const {requestCameraAccessIfNeeded} = useCameraPermission()
  const {requestPhotoAccessIfNeeded} = usePhotoLibraryPermission()
  const {requestVideoAccessIfNeeded} = useVideoLibraryPermission()
  const sheetWrapper = useSheetWrapper()

  const onPressImage = async () => {
    onShortcutPress?.('gallery')

    // On web, open the composer with the gallery picker auto-opening
    if (!IS_NATIVE) {
      onOpenComposer({openGallery: true})
      return
    }

    try {
      const [photoAccess, videoAccess] = await Promise.all([
        requestPhotoAccessIfNeeded(),
        requestVideoAccessIfNeeded(),
      ])

      if (!photoAccess) {
        if (!videoAccess) {
          return
        }
      }

      if (Keyboard.isVisible()) {
        Keyboard.dismiss()
      }

      const selectionCountRemaining = MAX_GALLERY_IMAGES
      const {assets, canceled} = await sheetWrapper(
        openUnifiedPicker({selectionCountRemaining}),
      )

      if (canceled) {
        return
      }

      if (assets.length > 0) {
        const imageUris = await Promise.all(
          assets
            .filter(asset => asset.mimeType?.startsWith('image/'))
            .slice(0, MAX_GALLERY_IMAGES)
            .map(async asset => ({
              uri: asset.uri,
              width: asset.width,
              height: asset.height,
              altText: await resolveAltFromMetadata(asset),
            })),
        )

        if (imageUris.length > 0) {
          onOpenComposer({imageUris})
        }
      }
    } catch (err) {
      if (!String(err).toLowerCase().includes('cancel')) {
        ax.logger.error('Error opening image picker', {error: err})
      }
    }
  }

  const onPressCamera = async () => {
    onShortcutPress?.('camera')

    try {
      if (!(await requestCameraAccessIfNeeded())) {
        return
      }

      if (Keyboard.isVisible()) {
        Keyboard.dismiss()
      }

      const image = await openCamera({
        mediaTypes: 'images',
      })
      if (!image) {
        return
      }

      onOpenComposer({
        imageUris: [
          {
            uri: image.path,
            width: image.width,
            height: image.height,
          },
        ],
      })
    } catch (err) {
      if (!String(err).toLowerCase().includes('cancel')) {
        ax.logger.error('Error opening camera', {error: err})
      }
    }
  }

  return (
    <View style={[a.flex_row, a.gap_md]}>
      {IS_NATIVE && (
        <Button
          onPress={e => {
            e.stopPropagation()
            void onPressCamera()
          }}
          label={l`Open camera`}
          accessibilityHint={l`Opens device camera`}
          variant="ghost"
          shape="round">
          {({hovered, pressed, focused}) => (
            <CameraIcon
              size="lg"
              style={{
                color:
                  hovered || pressed || focused
                    ? t.palette.primary_500
                    : t.palette.contrast_300,
              }}
            />
          )}
        </Button>
      )}
      <Button
        onPress={e => {
          e.stopPropagation()
          void onPressImage()
        }}
        label={l`Add image`}
        accessibilityHint={l`Opens image picker`}
        variant="ghost"
        shape="round">
        {({hovered, pressed, focused}) => (
          <ImageIcon
            size="lg"
            style={{
              color:
                hovered || pressed || focused
                  ? t.palette.primary_500
                  : t.palette.contrast_300,
            }}
          />
        )}
      </Button>
    </View>
  )
}
