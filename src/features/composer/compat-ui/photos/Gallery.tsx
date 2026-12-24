import {memo, useMemo, useState} from 'react'
import {
  findNodeHandle,
  type ImageStyle,
  Keyboard,
  type LayoutChangeEvent,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
  type ViewStyle,
} from 'react-native'
import {Image} from 'expo-image'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'
import {Trans} from '@lingui/react/macro'

import {useWebMediaQueries} from '#/lib/hooks/useWebMediaQueries'
import {type Dimensions} from '#/lib/media/types'
import {colors} from '#/lib/styles'
import {cropImage} from '#/state/gallery'
import {atoms as a, tokens, useTheme} from '#/alf'
import {Admonition} from '#/components/Admonition'
import * as Dialog from '#/components/Dialog'
import {ArrowRotateClockwise_Stroke2_Corner0_Rounded as RetryIcon} from '#/components/icons/ArrowRotate'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {Pencil_Stroke2_Corner0_Rounded as PencilIcon} from '#/components/icons/Pencil'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as TimesIcon} from '#/components/icons/Times'
import {Warning_Stroke2_Corner0_Rounded as WarningIcon} from '#/components/icons/Warning'
import {Loader} from '#/components/Loader'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_IOS, IS_NATIVE} from '#/env'
import {useThreadStore} from '#/features/composer/hooks'
import {
  type PostMediaImage,
  type PostMediaImageSource,
} from '#/features/composer/store/types'
import {EditImageDialog} from './EditImageDialog'
import {ImageAltTextDialog} from './ImageAltTextDialog'

const IMAGE_GAP = 8

interface GalleryProps {
  postId: string
  images: PostMediaImage[]
}

export let Gallery = (props: GalleryProps): React.ReactNode => {
  const [containerInfo, setContainerInfo] = useState<Dimensions>()

  const onLayout = (evt: LayoutChangeEvent) => {
    const {width, height} = evt.nativeEvent.layout
    setContainerInfo({
      width,
      height,
    })
  }

  return (
    <View onLayout={onLayout}>
      {containerInfo ? (
        <GalleryInner {...props} containerInfo={containerInfo} />
      ) : undefined}
    </View>
  )
}
Gallery = memo(Gallery)

interface GalleryInnerProps extends GalleryProps {
  containerInfo: Dimensions
}

const GalleryInner = ({postId, images, containerInfo}: GalleryInnerProps) => {
  const {isMobile} = useWebMediaQueries()
  const store = useThreadStore()

  const {altTextControlStyle, imageControlsStyle, imageStyle} = useMemo(() => {
    // Cap columns at 4 so tiles stay tappable when MAX_GALLERY_IMAGES is high;
    // n > 4 wraps to multiple rows via flexWrap on the gallery container.
    const columns = Math.min(images.length, 4)
    const side =
      images.length === 1
        ? 250
        : (containerInfo.width - IMAGE_GAP * (columns - 1)) / columns

    const isOverflow = isMobile && images.length > 2

    return {
      altTextControlStyle: isOverflow
        ? {left: 4, bottom: 4}
        : !isMobile && images.length < 3
          ? {left: 8, top: 8}
          : {left: 4, top: 4},
      imageControlsStyle: {
        display: 'flex' as const,
        flexDirection: 'row' as const,
        position: 'absolute' as const,
        ...(isOverflow
          ? {top: 4, right: 4, gap: 4}
          : !isMobile && images.length < 3
            ? {top: 8, right: 8, gap: 8}
            : {top: 4, right: 4, gap: 4}),
        zIndex: 1,
      },
      imageStyle: {
        height: side,
        width: side,
      },
    }
  }, [images.length, containerInfo, isMobile])

  return images.length !== 0 ? (
    <>
      <View testID="selectedPhotosView" style={styles.gallery}>
        {images.map(image => {
          return (
            <GalleryItem
              key={image.id}
              image={image}
              altTextControlStyle={altTextControlStyle}
              imageControlsStyle={imageControlsStyle}
              imageStyle={imageStyle}
              onChangeAltText={altText => {
                store.actions.setMediaAltText(postId, image.id, altText)
              }}
              onChangeSource={source => {
                store.actions.replaceImageSource(postId, image.id, source)
              }}
              onRetry={() => {
                store.actions.retryMediaUpload(postId, image.id)
              }}
              onRemove={() => {
                store.actions.removeMediaItem(postId, image.id)
              }}
            />
          )
        })}
      </View>
      {images.some(image => !image.altText) && (
        <Admonition type="info" style={[a.mt_sm]}>
          <Trans>
            Alt text describes images for blind and low-vision users, and helps
            give context to everyone.
          </Trans>
        </Admonition>
      )}
    </>
  ) : null
}

type GalleryItemProps = {
  image: PostMediaImage
  altTextControlStyle?: ViewStyle
  imageControlsStyle?: ViewStyle
  imageStyle?: ImageStyle
  onChangeAltText: (altText: string) => void
  /** Swaps in an edited source; undefined resets to the original. */
  onChangeSource: (source: PostMediaImageSource | undefined) => void
  onRetry: () => void
  onRemove: () => void
}

const GalleryItem = ({
  image,
  altTextControlStyle,
  imageControlsStyle,
  imageStyle,
  onChangeAltText,
  onChangeSource,
  onRetry,
  onRemove,
}: GalleryItemProps): React.ReactNode => {
  const {_} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()

  const altTextControl = Dialog.useDialogControl()
  const editControl = Dialog.useDialogControl()
  const [altBtnViewTag, setAltBtnViewTag] = useState<number>()
  const isUploading =
    image.upload.state === 'pending' || image.upload.state === 'uploading'

  const altBtnRef = (node: React.ComponentRef<typeof View> | null) => {
    // for iOS 26 fluid transition
    if (IS_IOS && node) {
      const tag = findNodeHandle(node)
      if (tag != null) setAltBtnViewTag(tag)
    }
  }

  const onImageEdit = () => {
    ax.metric('composer:image:edit', {
      platform: Platform.OS,
    })

    if (IS_NATIVE) {
      /* Crop from the original, so repeated edits don't compound. */
      const source = image.original ?? image
      cropImage({
        alt: '',
        source: {
          id: image.id,
          path: source.uri,
          width: source.width ?? 0,
          height: source.height ?? 0,
          mime: source.mimeType ?? 'image/jpeg',
        },
      }).then(
        next => {
          if (!next.transformed) return
          onChangeSource({
            uri: next.transformed.path,
            width: next.transformed.width,
            height: next.transformed.height,
            mimeType: next.transformed.mime,
          })
        },
        () => {
          // cancelled
        },
      )
    } else {
      editControl.open()
    }
  }

  const onAltTextEdit = () => {
    Keyboard.dismiss()
    altTextControl.open()
  }

  return (
    <View
      ref={altBtnRef}
      // the alt text sheet zooms out of this view, so Fabric mustn't flatten it
      collapsable={false}
      style={[imageStyle, a.rounded_md, t.atoms.bg_contrast_25]}
      // Fixes ALT and icons appearing with half opacity when the post is inactive
      renderToHardwareTextureAndroid>
      {/* Rendered first, so the controls stack above it at the same zIndex. */}
      {image.upload.state === 'failed' && (
        <View
          style={[
            a.absolute,
            a.inset_0,
            a.align_center,
            a.justify_center,
            a.rounded_md,
            {
              backgroundColor: 'rgba(0, 0, 0, 0.6)',
              zIndex: 1,
              pointerEvents: 'box-none',
            },
          ]}>
          {image.upload.retryable ? (
            <TouchableOpacity
              testID="retryPhotoUploadButton"
              accessibilityRole="button"
              accessibilityLabel={_(msg`Retry upload`)}
              accessibilityHint=""
              onPress={onRetry}
              style={[styles.imageControl, {width: 32, height: 32}]}>
              <RetryIcon width={18} style={{color: colors.white}} />
            </TouchableOpacity>
          ) : (
            <WarningIcon width={20} style={{color: colors.white}} />
          )}
        </View>
      )}

      <TouchableOpacity
        testID="altTextButton"
        accessibilityRole="button"
        accessibilityLabel={_(msg`Add alt text`)}
        accessibilityHint=""
        onPress={onAltTextEdit}
        style={[styles.altTextControl, altTextControlStyle]}>
        {image.altText.length !== 0 ? (
          <CheckIcon width={10} style={{color: t.palette.white}} />
        ) : (
          <PlusIcon width={10} style={{color: t.palette.white}} />
        )}
        <Text style={styles.altTextControlLabel} accessible={false}>
          <Trans>ALT</Trans>
        </Text>
      </TouchableOpacity>
      <View style={imageControlsStyle}>
        {/* Editing restarts the upload, so it waits until this one lands. */}
        {isUploading ? (
          <View
            accessible
            accessibilityLabel={_(msg`Uploading image`)}
            accessibilityHint=""
            style={[styles.imageControl, {pointerEvents: 'none'}]}>
            <Loader
              size="xs"
              fill={colors.white}
              style={{color: colors.white}}
            />
          </View>
        ) : (
          <TouchableOpacity
            testID="editPhotoButton"
            accessibilityRole="button"
            accessibilityLabel={_(msg`Edit image`)}
            accessibilityHint=""
            onPress={onImageEdit}
            style={styles.imageControl}>
            <PencilIcon width={12} style={{color: colors.white}} />
          </TouchableOpacity>
        )}
        <TouchableOpacity
          testID="removePhotoButton"
          accessibilityRole="button"
          accessibilityLabel={_(msg`Remove image`)}
          accessibilityHint=""
          onPress={onRemove}
          style={styles.imageControl}>
          <TimesIcon width={16} style={{color: colors.white}} />
        </TouchableOpacity>
      </View>
      {image.upload.state !== 'failed' && (
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={_(msg`Add alt text`)}
          accessibilityHint=""
          onPress={onAltTextEdit}
          style={styles.altTextHiddenRegion}
        />
      )}

      <Image
        testID="selectedPhotoImage"
        style={[styles.image, imageStyle, isUploading && {opacity: 0.5}]}
        source={{
          uri: image.uri,
        }}
        accessible={true}
        accessibilityIgnoresInvertColors
        enforceEarlyResizing
        cachePolicy="none"
        autoplay={false}
        contentFit="cover"
      />

      <MediaInsetBorder />

      <ImageAltTextDialog
        control={altTextControl}
        image={image}
        onChange={onChangeAltText}
        sourceViewTag={altBtnViewTag}
      />

      <EditImageDialog
        control={editControl}
        image={image.original ?? image}
        isEdited={!!image.original}
        onChange={onChangeSource}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  gallery: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: IMAGE_GAP,
    marginTop: 16,
  },
  image: {
    borderRadius: tokens.borderRadius.md,
  },
  imageControl: {
    width: 24,
    height: 24,
    borderRadius: tokens.borderRadius.md,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  altTextControl: {
    position: 'absolute',
    zIndex: 1,
    borderRadius: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  altTextControlLabel: {
    color: 'white',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 1,
  },
  altTextHiddenRegion: {
    position: 'absolute',
    left: 4,
    right: 4,
    bottom: 4,
    top: 30,
    zIndex: 1,
  },
})
