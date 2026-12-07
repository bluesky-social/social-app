import {describe, expect, it} from '@jest/globals'

import {type app} from '#/lexicons'
import {
  canAddSelfLabels,
  EDIT_WINDOW_MS,
  formatTimeRemaining,
  getAccountEditEligibility,
  getEditableText,
  getEditTimeRemaining,
  getSelfLabels,
  withAddedSelfLabels,
  withImageAltText,
} from './util'

const NOW = new Date('2026-11-26T12:00:00.000Z').getTime()

describe('getEditTimeRemaining', () => {
  it('counts down from when the post was indexed', () => {
    const indexedAt = new Date(NOW - 60_000).toISOString()
    expect(getEditTimeRemaining({indexedAt}, NOW)).toBe(EDIT_WINDOW_MS - 60_000)
  })

  it('is zero once the window has closed', () => {
    const indexedAt = new Date(NOW - EDIT_WINDOW_MS - 1).toISOString()
    expect(getEditTimeRemaining({indexedAt}, NOW)).toBe(0)
  })

  it('is zero for an invalid date', () => {
    expect(getEditTimeRemaining({indexedAt: 'nope'}, NOW)).toBe(0)
  })
})

describe('formatTimeRemaining', () => {
  it('formats as m:ss', () => {
    expect(formatTimeRemaining(EDIT_WINDOW_MS)).toBe('5:00')
    expect(formatTimeRemaining(269_000)).toBe('4:29')
    expect(formatTimeRemaining(9_000)).toBe('0:09')
  })

  it('rounds up, so 0:00 only shows once time is up', () => {
    expect(formatTimeRemaining(1)).toBe('0:01')
    expect(formatTimeRemaining(0)).toBe('0:00')
    expect(formatTimeRemaining(-5)).toBe('0:00')
  })
})

describe('getAccountEditEligibility', () => {
  const daysAgo = (days: number) =>
    new Date(NOW - days * 24 * 60 * 60_000).toISOString()

  it('allows accounts at least 7 days old', () => {
    expect(getAccountEditEligibility(daysAgo(7), NOW)).toEqual({
      eligible: true,
    })
    expect(getAccountEditEligibility(daysAgo(400), NOW)).toEqual({
      eligible: true,
    })
  })

  it('says how many days newer accounts have to wait', () => {
    expect(getAccountEditEligibility(daysAgo(0), NOW)).toEqual({
      eligible: false,
      daysLeft: 7,
    })
    expect(getAccountEditEligibility(daysAgo(6.5), NOW)).toEqual({
      eligible: false,
      daysLeft: 1,
    })
  })

  it('allows accounts without a known creation date', () => {
    expect(getAccountEditEligibility(undefined, NOW)).toEqual({eligible: true})
    expect(getAccountEditEligibility('nope', NOW)).toEqual({eligible: true})
  })
})

describe('getEditableText', () => {
  it('expands shortened links', () => {
    const text = 'see example.com/a-very-lo... for more'
    const start = 'see '.length
    const end = start + 'example.com/a-very-lo...'.length
    const record = {
      $type: 'app.bsky.feed.post',
      text,
      createdAt: '2026-11-26T12:00:00.000Z',
      facets: [
        {
          index: {byteStart: start, byteEnd: end},
          features: [
            {
              $type: 'app.bsky.richtext.facet#link',
              uri: 'https://example.com/a-very-long-path',
            },
          ],
        },
      ],
    } as unknown as app.bsky.feed.post.Main
    expect(getEditableText(record)).toBe(
      'see https://example.com/a-very-long-path for more',
    )
  })
})

describe('withImageAltText', () => {
  const image = (alt: string) => ({
    alt,
    image: {$type: 'blob', ref: 'cid', mimeType: 'image/jpeg', size: 1},
    aspectRatio: {width: 1, height: 1},
  })

  it('sets the alt text of each image and keeps everything else', () => {
    const embed = {
      $type: 'app.bsky.embed.images',
      images: [image('one'), image('')],
    } as unknown as app.bsky.feed.post.Main['embed']
    expect(withImageAltText(embed, ['one', 'two'])).toEqual({
      $type: 'app.bsky.embed.images',
      images: [image('one'), image('two')],
    })
  })

  it('sets alt text on the media of a record with media', () => {
    const embed = {
      $type: 'app.bsky.embed.recordWithMedia',
      record: {
        $type: 'app.bsky.embed.record',
        record: {uri: 'at://did:plc:a/app.bsky.feed.post/1', cid: 'cid'},
      },
      media: {$type: 'app.bsky.embed.images', images: [image('')]},
    } as unknown as app.bsky.feed.post.Main['embed']
    expect(withImageAltText(embed, ['new'])).toEqual({
      ...embed,
      media: {$type: 'app.bsky.embed.images', images: [image('new')]},
    })
  })

  it('sets alt text on gallery items', () => {
    const item = (alt: string) => ({
      $type: 'app.bsky.embed.gallery#image',
      ...image(alt),
    })
    const embed = {
      $type: 'app.bsky.embed.gallery',
      items: [item('a'), item('b')],
    } as unknown as app.bsky.feed.post.Main['embed']
    expect(withImageAltText(embed, ['a', 'new'])).toEqual({
      $type: 'app.bsky.embed.gallery',
      items: [item('a'), item('new')],
    })
  })

  it('leaves other embeds alone', () => {
    const embed = {
      $type: 'app.bsky.embed.external',
      external: {uri: 'https://example.com', title: '', description: ''},
    } as unknown as app.bsky.feed.post.Main['embed']
    expect(withImageAltText(embed, ['x'])).toBe(embed)
  })
})

describe('self-labels', () => {
  const image = {
    $type: 'app.bsky.embed.images',
    images: [
      {
        alt: '',
        image: {
          $type: 'blob',
          ref: {$link: 'bafkreib'},
          mimeType: 'image/jpeg',
          size: 1,
        },
      },
    ],
  } as unknown as app.bsky.feed.post.Main['embed']
  const record = (
    labels?: string[],
    embed: app.bsky.feed.post.Main['embed'] = image,
  ) =>
    ({
      $type: 'app.bsky.feed.post',
      text: 'hi',
      createdAt: '2026-11-26T12:00:00.000Z',
      embed,
      ...(labels && {
        labels: {
          $type: 'com.atproto.label.defs#selfLabels',
          values: labels.map(val => ({val})),
        },
      }),
    }) as app.bsky.feed.post.Main

  it('offers labels on posts with media, like the regular composer', () => {
    expect(canAddSelfLabels(record())).toBe(true)
    expect(canAddSelfLabels({...record(), embed: undefined})).toBe(false)
  })

  it('reads the self-labels the composer knows about', () => {
    expect(getSelfLabels(record(['nudity', 'custom']))).toEqual(['nudity'])
    expect(getSelfLabels(record())).toEqual([])
  })

  it('only adds labels, keeping the existing ones and their order', () => {
    expect(
      withAddedSelfLabels(record(['custom', 'nudity']), [
        'nudity',
        'graphic-media',
      ]),
    ).toEqual({
      $type: 'com.atproto.label.defs#selfLabels',
      values: [{val: 'custom'}, {val: 'nudity'}, {val: 'graphic-media'}],
    })
  })

  it('leaves the labels as they were when nothing is added', () => {
    const original = record(['porn'])
    expect(withAddedSelfLabels(original, ['porn'])).toBe(original.labels)
    expect(withAddedSelfLabels(record(), [])).toBeUndefined()
  })
})
