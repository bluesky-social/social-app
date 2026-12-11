import {type app} from '#/lexicons'

/** Web has no gallery viewer: gallery cards keep following their link. */
export function GalleryViewer(_props: {
  gallery: app.bsky.embed.external.ViewGallery
  onClose: () => void
}) {
  return null
}
