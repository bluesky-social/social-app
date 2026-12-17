import {createContext, useContext, useState} from 'react'
import {Modal} from 'react-native'

import {getGalleryImages} from '#/components/atmosphere/content'
import {GalleryViewer} from '#/components/atmosphere/GalleryViewer'
import {IS_WEB} from '#/env'
import {type app} from '#/lexicons'

type GalleryViewerContextValue = {
  /** Opens the viewer on the gallery with this AT URI. */
  open: (uri: string) => void
}

type InternalContextValue = GalleryViewerContextValue & {
  /** Whether `open` would show this gallery. */
  canOpen: (uri: string) => boolean
}

const GalleryViewerContext = createContext<InternalContextValue | undefined>(
  undefined,
)
GalleryViewerContext.displayName = 'GalleryViewerContext'

/**
 * Lets gallery cards inside it open a full-screen viewer on any of
 * `galleries`. Native only: on web, cards keep following their link.
 */
export function GalleryViewerScope({
  galleries,
  children,
}: {
  galleries: app.bsky.embed.external.ViewGallery[]
  children: React.ReactNode
}) {
  const [openUri, setOpenUri] = useState<string | undefined>()

  const canOpen = (uri: string) =>
    galleries.some(
      gallery => gallery.uri === uri && getGalleryImages(gallery).length > 0,
    )

  const value: InternalContextValue | undefined = IS_WEB
    ? undefined
    : {
        canOpen,
        open: uri => {
          if (canOpen(uri)) setOpenUri(uri)
        },
      }

  /*
   * The gallery may leave the feed while the viewer is open, e.g. after a
   * refresh. Close rather than land on some other gallery.
   */
  const openGallery =
    value && openUri
      ? galleries.find(
          gallery =>
            gallery.uri === openUri && getGalleryImages(gallery).length > 0,
        )
      : undefined

  return (
    <GalleryViewerContext.Provider value={value}>
      {children}
      {openGallery && (
        /*
         * A native modal, so touches can't reach the feed and pager
         * underneath the viewer.
         */
        <Modal
          visible
          animationType="fade"
          presentationStyle="fullScreen"
          statusBarTranslucent
          onRequestClose={() => setOpenUri(undefined)}>
          <GalleryViewer
            gallery={openGallery}
            onClose={() => setOpenUri(undefined)}
          />
        </Modal>
      )}
    </GalleryViewerContext.Provider>
  )
}

/**
 * The enclosing gallery viewer, or undefined outside a `GalleryViewerScope`
 * and on web.
 */
export function useGalleryViewer(): GalleryViewerContextValue | undefined {
  const context = useContext(GalleryViewerContext)
  return context && {open: context.open}
}

/**
 * Opens the enclosing viewer on this gallery, or undefined when there is no
 * viewer or the scope leaves this gallery out, e.g. one blurred by moderation
 * that the user revealed. Cards then follow their link as usual.
 */
export function useOpenGalleryViewer(uri: string): (() => void) | undefined {
  const context = useContext(GalleryViewerContext)
  if (!context || !context.canOpen(uri)) return undefined
  return () => context.open(uri)
}
