import {type app} from '#/lexicons'

/** Web has no gallery viewer: gallery cards keep following their link. */
export function GalleryViewer(_props: {
  galleries: app.bsky.embed.external.ViewGallery[]
  initialUri: string
  onClose: () => void
}) {
  return null
}
