import {type ModerationUI} from '@bsky/sdk/moderation'

import {type AtmosphereContent} from '#/components/atmosphere/content'
import {getMoreRowImages} from '../moreRowImages'
import {type ActivityGroupItem} from '../rows'
import {article, gallery, publication} from './fixtures'

function itemOf(content: AtmosphereContent, blur = false): ActivityGroupItem {
  return {
    uri: 'at://did:plc:paul/site.standard.document/1',
    content,
    moderation: {blur} as ModerationUI,
  }
}

function images(items: ActivityGroupItem[]) {
  return getMoreRowImages(items).map(image =>
    image.type === 'image' ? image.uri : `icon:${image.view.uri}`,
  )
}

describe('getMoreRowImages', () => {
  it('uses an article’s image, or else its publication’s icon, once each', () => {
    const view = (host: string, image?: `https://${string}`) => ({
      type: 'article' as const,
      view: article(host, {image}),
    })
    expect(
      images([
        itemOf(view('a.blog', 'https://cdn.test/a.jpg')),
        itemOf(view('b.blog')),
        itemOf(view('b.blog')),
        itemOf(view('c.blog', 'https://cdn.test/c.jpg'), true),
        itemOf(view('d.blog', 'https://cdn.test/d.jpg')),
        itemOf(view('e.blog', 'https://cdn.test/e.jpg')),
      ]),
    ).toEqual([
      'https://cdn.test/a.jpg',
      'icon:https://b.blog',
      'https://cdn.test/d.jpg',
    ])
  })

  it('uses a gallery’s first photo', () => {
    expect(images([itemOf({type: 'gallery', view: gallery()})])).toEqual([
      'https://cdn.example.com/thumb.jpg',
    ])
  })

  it('uses a publication’s icon', () => {
    expect(
      images([itemOf({type: 'publication', view: publication()})]),
    ).toEqual(['icon:https://paul.leaflet.pub'])
  })
})
