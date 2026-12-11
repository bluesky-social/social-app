import {useEffect} from 'react'
import {BackHandler, View} from 'react-native'
import {StatusBar} from 'expo-status-bar'

import {atoms as a, ThemeProvider, useTheme} from '#/alf'
import {setSystemUITheme} from '#/alf/util/systemUI'
import {getGalleryImages} from '#/components/atmosphere/content'
import {GalleryPage} from '#/components/atmosphere/GalleryViewer/GalleryPage'
import {type app} from '#/lexicons'

/**
 * A full-screen takeover for one gallery. Swiping sideways pages through its
 * photos.
 */
export function GalleryViewer({
  gallery,
  onClose,
}: {
  gallery: app.bsky.embed.external.ViewGallery
  onClose: () => void
}) {
  const appTheme = useTheme()

  useEffect(() => {
    // Added after the shell's listener, so it runs first.
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose()
        return true
      },
    )
    return () => subscription.remove()
  }, [onClose])

  useEffect(() => {
    setSystemUITheme('lightbox', appTheme)
    return () => setSystemUITheme('theme', appTheme)
  }, [appTheme])

  if (!getGalleryImages(gallery).length) return null

  return (
    <ThemeProvider theme="dark">
      <GalleryViewerFrame>
        <StatusBar animated style="light" />
        <GalleryPage gallery={gallery} onClose={onClose} />
      </GalleryViewerFrame>
    </ThemeProvider>
  )
}

/** The black, full-screen, modal surface everything sits on. */
function GalleryViewerFrame({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <View
      testID="galleryViewer"
      aria-modal
      accessibilityViewIsModal
      style={[a.absolute, a.inset_0, {backgroundColor: t.palette.black}]}>
      {children}
    </View>
  )
}
