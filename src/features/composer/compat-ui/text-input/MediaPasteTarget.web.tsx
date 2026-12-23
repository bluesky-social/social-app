import {useEffect, useRef, useState} from 'react'
import {StyleSheet, View} from 'react-native'
import Animated, {FadeIn, FadeOut} from 'react-native-reanimated'
import {Trans} from '@lingui/react/macro'

import {blobToDataUri, isUriImage} from '#/lib/media/util'
import {atoms as a, useTheme} from '#/alf'
import {Portal} from '#/components/Portal'
import {Text} from '#/components/Typography'

/**
 * Web: adds images and videos pasted into the wrapped input, and, while the
 * post is active, ones dropped anywhere on the page.
 */
export function MediaPasteTarget({
  isActive,
  onPhotoPasted,
  children,
}: {
  isActive: boolean
  onPhotoPasted: (uri: string) => void
  onError: (message: string) => void
  children: React.ReactNode
}) {
  const t = useTheme()
  const ref = useRef<React.ComponentRef<typeof View>>(null)
  const [isDropping, setIsDropping] = useState(false)
  const onPhotoPastedRef = useRef(onPhotoPasted)
  onPhotoPastedRef.current = onPhotoPasted

  /* Paste events bubble up from the input to this wrapper. */
  useEffect(() => {
    const node = ref.current as unknown as HTMLElement | null
    if (!node) return
    const onPaste = (event: ClipboardEvent) => {
      if (!event.clipboardData) return
      getImageOrVideoFromItems(event.clipboardData.items, uri =>
        onPhotoPastedRef.current(uri),
      )
    }
    node.addEventListener('paste', onPaste)
    return () => node.removeEventListener('paste', onPaste)
  }, [])

  useEffect(() => {
    if (!isActive) return
    const onDrop = (event: DragEvent) => {
      if (event.dataTransfer) {
        getImageOrVideoFromItems(event.dataTransfer.items, uri =>
          onPhotoPastedRef.current(uri),
        )
      }
      event.preventDefault()
      setIsDropping(false)
    }
    const onDragEnter = (event: DragEvent) => {
      event.preventDefault()
      if (event.dataTransfer?.types.includes('Files')) setIsDropping(true)
    }
    const onDragLeave = (event: DragEvent) => {
      event.preventDefault()
      setIsDropping(false)
    }
    document.body.addEventListener('drop', onDrop)
    document.body.addEventListener('dragenter', onDragEnter)
    document.body.addEventListener('dragover', onDragEnter)
    document.body.addEventListener('dragleave', onDragLeave)
    return () => {
      document.body.removeEventListener('drop', onDrop)
      document.body.removeEventListener('dragenter', onDragEnter)
      document.body.removeEventListener('dragover', onDragEnter)
      document.body.removeEventListener('dragleave', onDragLeave)
    }
  }, [isActive])

  return (
    <>
      <View ref={ref}>{children}</View>
      {isDropping && (
        <Portal>
          <Animated.View
            style={styles.dropContainer}
            entering={FadeIn.duration(80)}
            exiting={FadeOut.duration(80)}>
            <View
              style={[
                t.atoms.bg,
                t.atoms.border_contrast_low,
                styles.dropModal,
              ]}>
              <Text
                style={[
                  a.text_lg,
                  a.font_semi_bold,
                  t.atoms.text_contrast_medium,
                  t.atoms.border_contrast_high,
                  styles.dropText,
                ]}>
                <Trans>Drop to add images</Trans>
              </Text>
            </View>
          </Animated.View>
        </Portal>
      )}
    </>
  )
}

function getImageOrVideoFromItems(
  items: DataTransferItemList,
  callback: (uri: string) => void,
) {
  for (const item of Array.from(items)) {
    if (item.type === 'text/plain') {
      item.getAsString(text => {
        if (!isUriImage(text)) return
        fetch(text)
          .then(response => response.blob())
          .then(blob => {
            if (
              blob.type.startsWith('image/') ||
              blob.type.startsWith('video/')
            ) {
              return blobToDataUri(blob).then(callback)
            }
          })
          .catch(() => {})
      })
    } else if (
      item.type.startsWith('image/') ||
      item.type.startsWith('video/')
    ) {
      const file = item.getAsFile()
      if (file) blobToDataUri(file).then(callback, () => {})
    }
  }
}

const styles = StyleSheet.create({
  dropContainer: {
    backgroundColor: '#0007',
    pointerEvents: 'none',
    alignItems: 'center',
    justifyContent: 'center',
    // @ts-expect-error web only
    position: 'fixed',
    padding: 16,
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  dropModal: {
    boxShadow: 'rgba(0, 0, 0, 0.3) 0px 5px 20px',
    padding: 8,
    borderWidth: 1,
    borderRadius: 16,
  },
  dropText: {
    paddingVertical: 44,
    paddingHorizontal: 36,
    borderStyle: 'dashed',
    borderRadius: 8,
    borderWidth: 2,
  },
})
