import {type $Typed} from '@atproto/lex'
import {moderateProfile, type ModerationOpts} from '@bsky/sdk/moderation'

import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {app, place, site, social} from '#/lexicons'
import * as bsky from '#/types/bsky'

/** The view each card renders, already checked to be renderable. */
export type AtmosphereContent =
  | {type: 'article'; view: app.bsky.embed.external.ViewArticle}
  | {type: 'publication'; view: app.bsky.embed.external.ViewArticlePublication}
  | {type: 'gallery'; view: app.bsky.embed.external.ViewGallery}
  | {type: 'livestream'; view: app.bsky.embed.external.ViewLivestream}

/** The record collection each kind of content card is about. */
export const ATMOSPHERE_CONTENT_COLLECTIONS = {
  article: site.standard.document.$type,
  publication: site.standard.publication.$type,
  gallery: social.grain.gallery.$type,
  livestream: place.stream.livestream.$type,
} as const satisfies Record<AtmosphereContent['type'], string>

export function getAssociatedProfile(
  profiles?: app.bsky.actor.defs.ProfileViewBasic[],
): app.bsky.actor.defs.ProfileViewBasic | undefined {
  const profile = profiles?.[0]
  /*
   * Associated profiles from the appview omit `$type`, so a `$type` check
   * would reject valid profiles. Fully validate instead, which permits an
   * implicit `$type`.
   */
  return bsky.matches(app.bsky.actor.defs.profileViewBasic, profile)
    ? profile
    : undefined
}

/** A profile's display name, or its handle, as moderation allows. */
export function getProfileName(
  profile: app.bsky.actor.defs.ProfileViewBasic,
  moderationOpts: ModerationOpts | undefined,
) {
  return sanitizeDisplayName(
    profile.displayName || sanitizeHandle(profile.handle),
    moderationOpts
      ? moderateProfile(profile, moderationOpts).ui('displayName')
      : undefined,
  )
}

/**
 * A profile's banner. The appview includes it in basic profile views since
 * bluesky-social/atproto#6177, but the published `app.bsky.actor.defs` schema
 * doesn't list it yet. Validation keeps unknown fields, so it's still there.
 */
export function getProfileBanner(
  profile: app.bsky.actor.defs.ProfileViewBasic,
): string | undefined {
  const {banner} = profile as {banner?: unknown}
  return typeof banner === 'string' ? banner : undefined
}

/** The most images a gallery card shows from one gallery. */
const MAX_GALLERY_IMAGES = 10

/**
 * Valid, supported images in server order, capped at ten. Unsupported union
 * members and images that fail schema validation are skipped.
 */
export function getGalleryImages(
  gallery: app.bsky.embed.external.ViewGallery,
): $Typed<app.bsky.embed.external.ViewGalleryImage>[] {
  return gallery.items
    .filter(
      (item): item is $Typed<app.bsky.embed.external.ViewGalleryImage> =>
        bsky.isType(app.bsky.embed.external.viewGalleryImage, item) &&
        bsky.matches(app.bsky.embed.external.viewGalleryImage, item),
    )
    .slice(0, MAX_GALLERY_IMAGES)
}

export function getGalleryImage(
  gallery: app.bsky.embed.external.ViewGallery,
): $Typed<app.bsky.embed.external.ViewGalleryImage> | undefined {
  return getGalleryImages(gallery)[0]
}
