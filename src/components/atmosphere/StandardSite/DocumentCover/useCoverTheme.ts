import {useState} from 'react'
import {moderateProfile} from '@bsky/sdk/moderation'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {STALE} from '#/state/queries'
import {useProfileQuery} from '#/state/queries/profile'
import {useTheme, utils} from '#/alf'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {useImageEdgeColor} from '#/components/atmosphere/edgeColor'
import {
  getImageBodyColor,
  getPublicationCardTheme,
} from '#/components/atmosphere/StandardSite/cardTheme'
import {isLightColor} from '#/components/atmosphere/StandardSite/utils'
import {type app} from '#/lexicons'

/**
 * Picks an article card's image and the colors its details sit on: the
 * article's own image, else its author's profile banner, each continued into
 * the body by its edge color; else the publication's colors; else the app's
 * theme.
 */
export function useCoverTheme(view: app.bsky.embed.external.ViewArticle) {
  const appTheme = useTheme()
  const author = getAssociatedProfile(view.associatedProfiles)
  const publication = view.publisher
  const publicationTheme = publication && getPublicationCardTheme(publication)
  const banner = useAuthorBanner(view.image ? undefined : author)
  const image = view.image || banner
  const hasImage = !!image
  // Read once the card's own image has loaded; see `useImageEdgeColor`.
  const [imageLoaded, setImageLoaded] = useState(false)
  const edgeColor = useImageEdgeColor(image, {enabled: imageLoaded})
  const edgeBody = edgeColor ? getImageBodyColor(edgeColor) : undefined

  /*
   * The details sit on the image's edge color or the publication's color, so
   * the controls use whichever theme reads on it. A plain card follows the
   * app's theme. Until the edge color is read the body is dark.
   */
  let themeName = appTheme.name
  if (hasImage) {
    themeName = edgeBody?.isLight ? 'light' : 'dark'
  } else if (publicationTheme) {
    themeName = isLightColor(publicationTheme.accentForeground)
      ? 'dark'
      : 'light'
  }
  const t = useTheme(themeName)
  const bodyColor = edgeBody?.color ?? t.atoms.bg_contrast_25.backgroundColor
  /* What the footer sits on, for the ring around the recommenders' faces. */
  const cardColor = hasImage
    ? bodyColor
    : (publicationTheme?.accent ?? t.atoms.bg_contrast_25.backgroundColor)
  let color = t.atoms.text.color
  if (!hasImage && publicationTheme) color = publicationTheme.accentForeground

  return {
    image,
    publicationTheme,
    onImageLoad: () => setImageLoaded(true),
    themeName,
    bodyColor,
    cardColor,
    color,
    subtleColor: utils.alpha(color, 0.75),
    labelColor: utils.alpha(color, 0.65),
  }
}

/**
 * The author's profile banner, for an article with no image of its own. The
 * article's view only carries the author's basic profile, so this loads the
 * full one. Pass no author to skip it.
 */
function useAuthorBanner(author?: app.bsky.actor.defs.ProfileViewBasic) {
  const moderationOpts = useModerationOpts()
  const {data: profile} = useProfileQuery({
    did: author?.did,
    staleTime: STALE.MINUTES.FIVE,
  })
  if (!author || !profile?.banner) return undefined
  if (
    moderationOpts &&
    moderateProfile(profile, moderationOpts).ui('banner').blur
  ) {
    return undefined
  }
  return profile.banner
}
