import {type app, type com, site} from '#/lexicons'
import {
  getLegiblePublicationTheme,
  getPublicationCardTheme,
  getPublicationTheme,
  isStandardSiteDocumentUri,
  isStandardSiteEmbed,
  isStandardSitePublicationUri,
  withPostLinkThumb,
} from '../utils'

const CID = 'bafyreicl6ujc6ncfktctxxroxognfn7d2fqavvrryoc2lv6m4i6hpbkfti'

function ref(collection: string): com.atproto.repo.strongRef.Main {
  return {uri: `at://did:plc:abc/${collection}/foo`, cid: CID}
}

function makeArticle(
  partial: Partial<app.bsky.embed.external.ViewArticle> = {},
): app.bsky.embed.external.ViewArticle {
  return {
    uri: 'https://example.com/post',
    title: 'title',
    description: 'description',
    ...partial,
  }
}

describe('isStandardSiteEmbed', () => {
  it('returns true when any associated ref is in the site.standard namespace', () => {
    expect(
      isStandardSiteEmbed(
        makeArticle({
          associatedRefs: [ref(site.standard.publication.$type)],
        }),
      ),
    ).toBe(true)
  })

  it('returns false for unrelated associated refs', () => {
    expect(
      isStandardSiteEmbed(
        makeArticle({associatedRefs: [ref('app.bsky.feed.post')]}),
      ),
    ).toBe(false)
  })

  it('returns falsy when associatedRefs is missing', () => {
    expect(isStandardSiteEmbed(makeArticle())).toBeFalsy()
  })
})

describe('StandardSite record refs', () => {
  it('matches the exact document collection', () => {
    expect(isStandardSiteDocumentUri(ref(site.standard.document.$type))).toBe(
      true,
    )
    expect(
      isStandardSiteDocumentUri(ref(`${site.standard.document.$type}.other`)),
    ).toBe(false)
  })

  it('matches the exact publication collection', () => {
    expect(
      isStandardSitePublicationUri(ref(site.standard.publication.$type)),
    ).toBe(true)
    expect(
      isStandardSitePublicationUri(
        ref(`${site.standard.publication.$type}.other`),
      ),
    ).toBe(false)
  })
})

describe('getPublicationTheme', () => {
  function publication(
    theme?: app.bsky.embed.external.ViewArticlePublicationTheme,
  ): app.bsky.embed.external.ViewArticlePublication {
    return {
      uri: 'https://example.com',
      title: 'Publication',
      description: '',
      theme,
    }
  }

  it('reads and normalizes the new hex colors', () => {
    const theme = {accent: '#123456', accentForeground: '#fff'}
    expect(getPublicationTheme(publication(theme))).toEqual({
      accent: '#123456',
      accentForeground: '#ffffff',
    })
  })

  it('keeps theme colors opaque so the contrast check matches the rendering', () => {
    expect(
      getPublicationTheme(
        publication({accent: '#12345600', accentForeground: '#ffffffff'}),
      ),
    ).toEqual({accent: '#123456', accentForeground: '#ffffff'})
  })

  it.each([
    undefined,
    {},
    {accent: '#123456'},
    {accent: 'invalid', accentForeground: '#ffffff'},
    {accent: '#123456', accentForeground: '#nope'},
  ])('keeps ALF defaults for an absent or invalid pair: %j', theme => {
    expect(getPublicationTheme(publication(theme))).toBeUndefined()
  })

  it.each([
    {accent: '#4a7318', legible: true},
    {accent: '#eeeeee', legible: false},
  ])(
    'only keeps a legible pair for publication headers: $accent',
    ({accent, legible}) => {
      const theme = {accent, accentForeground: '#ffffff'}
      expect(getLegiblePublicationTheme(publication(theme))).toEqual(
        legible ? theme : undefined,
      )
    },
  )
})

describe('getPublicationCardTheme', () => {
  const full = {
    background: '#0b0b0b',
    foreground: '#ffffff',
    accent: '#c2410c',
    accentForeground: '#ffffff',
  }
  const publication = (
    theme: app.bsky.embed.external.ViewArticlePublicationTheme,
  ): app.bsky.embed.external.ViewArticlePublication => ({
    uri: 'https://example.com',
    title: 'Publication',
    description: '',
    theme,
  })

  it('keeps a full, legible set of colors', () => {
    expect(getPublicationCardTheme(publication(full))).toEqual(full)
  })

  it.each([
    ['a missing color', {...full, background: undefined}],
    ['illegible text', {...full, foreground: '#222222'}],
    ['an illegible button', {...full, accentForeground: '#d0501c'}],
  ])('drops a set with %s', (_, theme) => {
    expect(getPublicationCardTheme(publication(theme))).toBeUndefined()
  })
})

describe('withPostLinkThumb', () => {
  const thumb = 'https://cdn.example.com/thumb.jpg'
  const cover = 'https://cdn.example.com/cover.jpg'
  const link = (uri: string) =>
    ({
      uri,
      title: '',
      description: '',
      thumb,
    }) as app.bsky.embed.external.ViewExternal

  it.each([
    'https://blog.cosmik.network/sose-keynote-tim/l-quote/2.1_197-2.1_226#2.1_197',
    'https://news.offprint.app/a/3my6obmsl6t23-a-new-editor/q/2:0-40',
    'https://news.offprint.app/a/3my6obmsl6t23-a-new-editor/q/2:0-3:12',
    'https://mikes-input.pckt.blog/developing-my-first-game-6g3gkgj/699/1105',
    'https://airjohnpro.com/1997-think-really-different-zcxcdj6/1779/2114/',
  ])('prefers the thumbnail of a quote link: %s', uri => {
    expect(
      withPostLinkThumb(makeArticle({image: cover}), link(uri)).image,
    ).toBe(thumb)
  })

  it.each([
    'https://mikes-input.pckt.blog/developing-my-first-game-6g3gkgj',
    'https://news.offprint.app/a/3my6obmsl6t23-a-new-editor',
    'https://example.com/2024/quote',
    'not a url',
  ])('keeps the article image, or lack of one, for other links: %s', uri => {
    for (const view of [makeArticle({image: cover}), makeArticle()]) {
      expect(withPostLinkThumb(view, link(uri))).toBe(view)
    }
  })

  it('uses the thumbnail of a quote link when the article has no image', () => {
    expect(
      withPostLinkThumb(
        makeArticle(),
        link('https://news.offprint.app/a/3my6obmsl6t23/q/2:0-40'),
      ).image,
    ).toBe(thumb)
  })

  it('keeps the article image for a quote link without a thumbnail', () => {
    const view = makeArticle({image: cover})
    expect(
      withPostLinkThumb(view, {
        ...link('https://news.offprint.app/a/3my6obmsl6t23/q/2:0-40'),
        thumb: undefined,
      }),
    ).toBe(view)
  })
})
