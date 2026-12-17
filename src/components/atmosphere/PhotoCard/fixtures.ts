import {Asset} from 'expo-asset'

import {IS_WEB} from '#/env'
import {type app} from '#/lexicons'

/*
 * The card validates photo URLs, which must be absolute. Web serves assets
 * from a relative path.
 */
export function asUri(value: string) {
  const uri =
    IS_WEB && value.startsWith('/') ? window.location.origin + value : value
  return uri as `${string}:${string}`
}

export const kawaii = asUri(
  Asset.fromModule(require('../../../../assets/kawaii.png')).uri,
)
export const welcome = asUri(
  Asset.fromModule(require('../../../../assets/images/welcome-modal-bg.jpg'))
    .uri,
)

/*
 * Different aspect ratios exercise cover and preview cropping. A few assets
 * stand in for portrait, square and wide photos.
 */
function photo(
  uri: `${string}:${string}`,
  width: number,
  height: number,
  alt?: string,
) {
  return {
    $type: 'app.bsky.embed.external#viewGalleryImage' as const,
    thumbnail: uri,
    fullsize: uri,
    alt,
    aspectRatio: {width, height},
  }
}

const author = {
  did: 'did:plc:abcdefghijklmnopqrstuvwx',
  handle: 'riley.example.com',
  displayName: 'Riley Rivers',
} satisfies app.bsky.actor.defs.ProfileViewBasic

const knownLikers = [
  {
    did: 'did:plc:liker1liker1liker1liker1l',
    handle: 'danielle.example.com',
    displayName: 'danielle yuhan',
    avatar: welcome,
  },
  {
    did: 'did:plc:liker2liker2liker2liker2l',
    handle: 'sam.example.com',
    displayName: 'Sam Okafor',
    avatar: kawaii,
  },
] satisfies app.bsky.actor.defs.ProfileViewBasic[]

/*
 * No `associatedRefs`, so the card has no record to favorite: tapping the
 * heart can't write to the signed-in account. The heart and count render
 * read-only here, styled the same as the button.
 */
export const base = {
  uri: 'https://grain.social/profile/riley.example.com/gallery/storybook',
  providerId: 'grain.social',
  title: 'Weekend wander',
  description:
    'Golden hour in the field, a coffee stop in Richmond, and a first look at next year’s venue.',
  createdAt: '2026-11-21T12:00:00.000Z',
  likeCount: 7,
  associatedProfiles: [author],
  viewer: {knownLikers},
  items: [
    photo(welcome, 3, 4, 'A long shadow across a grassy field'),
    photo(kawaii, 4, 5),
    photo(welcome, 16, 9),
    photo(kawaii, 1, 1),
  ],
} satisfies app.bsky.embed.external.ViewGallery
