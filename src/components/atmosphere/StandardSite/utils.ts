import {AtUri} from '@atproto/syntax'

import {contrastRatio, hexToRgb, rgbToHex} from '#/alf/util/colorGeneration'
import {type app, type com, site} from '#/lexicons'

export function isStandardSiteDocumentUri(
  ref: com.atproto.repo.strongRef.Main,
) {
  return new AtUri(ref.uri).collection === site.standard.document.$type
}

export function isStandardSitePublicationUri(
  ref: com.atproto.repo.strongRef.Main,
) {
  return new AtUri(ref.uri).collection === site.standard.publication.$type
}

export function isStandardSiteUri(ref: com.atproto.repo.strongRef.Main) {
  return new AtUri(ref.uri).collection.startsWith('site.standard.')
}

export function isStandardSiteEmbed(
  view:
    | app.bsky.embed.external.ViewArticle
    | app.bsky.embed.external.ViewArticlePublication,
) {
  return view.associatedRefs?.some(ref => isStandardSiteUri(ref))
}

/**
 * Post links whose thumbnail should replace the article's own image.
 *
 * TODO: match the real path pattern(s). Until then every link qualifies.
 */
function prefersPostLinkThumb(_url: string) {
  return true
}

/**
 * Swaps in the thumbnail from the post's link card when the article has no
 * image, or when the link matches `prefersPostLinkThumb`. Returns the same
 * view when nothing changes, so callers can tell whether the image was
 * borrowed.
 */
export function withPostLinkThumb(
  view: app.bsky.embed.external.ViewArticle,
  link: app.bsky.embed.external.ViewExternal,
): app.bsky.embed.external.ViewArticle {
  const {thumb, uri} = link
  if (!thumb || thumb === view.image) return view
  if (view.image && !prefersPostLinkThumb(uri)) return view
  return {...view, image: thumb}
}

/** Normalizes to opaque hex so contrast checks match the rendered colors. */
export function getPublicationTheme(
  view: app.bsky.embed.external.ViewArticlePublication,
) {
  const accent = hexToRgb(view.theme?.accent ?? '')
  const foreground = hexToRgb(view.theme?.accentForeground ?? '')
  if (!accent || !foreground) return undefined
  return {
    accent: rgbToHex(accent.r, accent.g, accent.b),
    accentForeground: rgbToHex(foreground.r, foreground.g, foreground.b),
  }
}

/** Publication colors with enough contrast for header text (WCAG AA). */
export function getLegiblePublicationTheme(
  view: app.bsky.embed.external.ViewArticlePublication,
) {
  const theme = getPublicationTheme(view)
  if (
    !theme ||
    (contrastRatio(theme.accent, theme.accentForeground) ?? 0) < 4.5
  ) {
    return undefined
  }
  return theme
}
