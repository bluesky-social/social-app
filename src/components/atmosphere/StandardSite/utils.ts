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

/**
 * The publication's owner: the repo that holds its publication record. Works
 * on any view whose associated records include the publication, such as a
 * document's.
 */
export function getPublicationAuthor(view: {
  associatedRefs?: com.atproto.repo.strongRef.Main[]
  associatedProfiles?: app.bsky.actor.defs.ProfileViewBasic[]
}): app.bsky.actor.defs.ProfileViewBasic | undefined {
  const publicationRef = view.associatedRefs?.find(isStandardSitePublicationUri)
  const authorDid = publicationRef && new AtUri(publicationRef.uri).host
  return authorDid
    ? view.associatedProfiles?.find(p => p.did === authorDid)
    : undefined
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
 * Paths of links that share a quoted passage. These platforms render the
 * quote into the link's og:image, so it beats the article's cover image.
 * Matched on path alone, since all of them support custom domains.
 */
const QUOTE_LINK_PATHS = [
  // Leaflet: /<document>/l-quote/<range>
  /\/l-quote\//,
  // Offprint: /a/<article>/q/<range>
  /\/q\/[^/]+\/?$/,
  // pckt: /<post>/<startOffset>/<endOffset>
  /\/\d+\/\d+\/?$/,
]

/** Post links whose thumbnail should replace the article's own image. */
function prefersPostLinkThumb(url: string) {
  let pathname: string
  try {
    pathname = new URL(url).pathname
  } catch {
    return false
  }
  return QUOTE_LINK_PATHS.some(pattern => pattern.test(pathname))
}

/**
 * Articles show the document's own image (or none), except that a quote link
 * (see `prefersPostLinkThumb`) with a thumbnail shows that thumbnail instead.
 * Returns the same view when nothing changes, so callers can tell whether the
 * image was borrowed.
 */
export function withPostLinkThumb(
  view: app.bsky.embed.external.ViewArticle,
  link: app.bsky.embed.external.ViewExternal,
): app.bsky.embed.external.ViewArticle {
  const {thumb, uri} = link
  if (!thumb || thumb === view.image || !prefersPostLinkThumb(uri)) return view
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

/** Normalizes a hex color to opaque `#rrggbb`, if it parses. */
function toOpaqueHex(color: string | undefined) {
  const rgb = hexToRgb(color ?? '')
  return rgb ? rgbToHex(rgb.r, rgb.g, rgb.b) : undefined
}

/**
 * A publication's full color scheme, for a card in its own colors. Only when
 * it has every color, and its text and button labels have enough contrast
 * (WCAG AA).
 */
export function getPublicationCardTheme(
  view: app.bsky.embed.external.ViewArticlePublication,
) {
  const background = toOpaqueHex(view.theme?.background)
  const foreground = toOpaqueHex(view.theme?.foreground)
  const accent = toOpaqueHex(view.theme?.accent)
  const accentForeground = toOpaqueHex(view.theme?.accentForeground)
  if (!background || !foreground || !accent || !accentForeground) return
  if (
    (contrastRatio(background, foreground) ?? 0) < 4.5 ||
    (contrastRatio(accent, accentForeground) ?? 0) < 4.5
  ) {
    return
  }
  return {background, foreground, accent, accentForeground}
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
