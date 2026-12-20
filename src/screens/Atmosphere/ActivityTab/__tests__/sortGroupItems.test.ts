import {type ModerationUI} from '@bsky/sdk/moderation'

import {
  article,
  moderationOpts,
  publication,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {sortGroupItems} from '#/screens/Atmosphere/ActivityTab/data/sortGroupItems'
import {type AtmosphereContent} from '#/components/atmosphere/content'
import {type app} from '#/lexicons'

const clean = {blur: false} as ModerationUI
const blurred = {blur: true} as ModerationUI

function articleItem(
  name: string,
  {
    image,
    likeCount,
    knownLikerCount,
    moderation = clean,
  }: {
    image?: `${string}:${string}`
    likeCount?: number
    knownLikerCount?: number
    moderation?: ModerationUI
  } = {},
) {
  const content: AtmosphereContent = {
    type: 'article',
    view: {
      ...article(`${name}.pckt.blog`),
      image,
      likeCount,
      viewer: {knownLikerCount},
    },
  }
  return {name, content, moderation}
}

type Item = {
  name: string
  content: AtmosphereContent
  moderation: ModerationUI
}

function names(items: Item[]) {
  return sortGroupItems(items, moderationOpts).map(item => item.name)
}

describe('sortGroupItems', () => {
  it('leads with the most popular item with an image, then sorts by popularity', () => {
    expect(
      names([
        articleItem('new', {likeCount: 1}),
        articleItem('popular', {likeCount: 30}),
        articleItem('pictured', {image: 'https://img', likeCount: 2}),
        articleItem('pictured-more', {image: 'https://img', likeCount: 5}),
      ]),
    ).toEqual(['pictured-more', 'popular', 'pictured', 'new'])
  })

  it('ranks people the viewer follows above totals, then breaks ties with images and recency', () => {
    expect(
      names([
        articleItem('total', {likeCount: 100}),
        articleItem('known', {likeCount: 1, knownLikerCount: 2}),
        articleItem('tie-newer', {likeCount: 1}),
        articleItem('tie-pictured', {image: 'https://img', likeCount: 1}),
        articleItem('tie-older', {likeCount: 1}),
      ]),
    ).toEqual(['tie-pictured', 'known', 'total', 'tie-newer', 'tie-older'])
  })

  it('sinks blurred items, even with an image', () => {
    expect(
      names([
        articleItem('blurred', {
          image: 'https://img',
          likeCount: 50,
          moderation: blurred,
        }),
        articleItem('plain', {likeCount: 1}),
        articleItem('also-plain'),
      ]),
    ).toEqual(['plain', 'also-plain', 'blurred'])
  })

  it('counts a publication author’s banner as an image', () => {
    const pub = (name: string, banner?: string) => ({
      name,
      moderation: clean,
      content: {
        type: 'publication',
        view: {
          ...publication(),
          associatedRefs: [
            {
              uri: 'at://did:plc:author/site.standard.publication/1',
              cid: 'cid',
            },
          ],
          associatedProfiles: [
            {
              did: 'did:plc:author',
              handle: 'author.test',
              banner,
            } as app.bsky.actor.defs.ProfileViewBasic,
          ],
        },
      } as AtmosphereContent,
    })
    expect(names([pub('plain'), pub('banner', 'banner.jpg')])).toEqual([
      'banner',
      'plain',
    ])
  })
})
