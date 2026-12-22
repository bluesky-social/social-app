import '#/lib/moderation/label-definitions'

import {
  moderatePost,
  moderateProfile,
  type ModerationOpts,
} from '@bsky/sdk/moderation'

import {lookupLabelValueDefinition} from '#/lib/moderation'
import {getDefinition} from '#/lib/moderation/useLabelInfo'
import {type app} from '#/lexicons'

// These modules are only needed by the hooks next to the lookups under test.
jest.mock('#/components/Pills', () => ({}))
jest.mock('#/state/preferences', () => ({}))
jest.mock('#/lib/moderation/useGlobalLabelStrings', () => ({}))

const values = [
  'not-a-defined-label',
  ...Object.getOwnPropertyNames(Object.prototype),
]
const author = 'did:web:author.test' as const
const labeler = 'did:web:labeler.test' as const
const postUri = `at://${author}/app.bsky.feed.post/1` as const
const profileUri = `at://${author}/app.bsky.actor.profile/self` as const
const cts = '2026-01-01T00:00:00.000Z'

const opts = (labelers: (typeof labeler)[] = []): ModerationOpts => ({
  userDid: 'did:web:viewer.test',
  prefs: {
    adultContentEnabled: true,
    labels: {},
    labelers: labelers.map(did => ({did, labels: {}})),
    mutedWords: [],
    hiddenPosts: [],
  },
  labelDefs: {},
})

const profile = (vals: string[] = []) =>
  ({
    did: author,
    handle: 'author.test',
    labels: vals.map(val => ({src: author, uri: profileUri, val, cts})),
  }) as app.bsky.actor.defs.ProfileViewBasic

const post = (src: string, vals: string[], profileVals: string[] = []) =>
  ({
    $type: 'app.bsky.feed.defs#postView',
    uri: postUri,
    cid: 'bafyreicl6ujc6ncfktctxxroxognfn7d2fqavvrryoc2lv6m4i6hpbkfti',
    author: profile(profileVals),
    record: {$type: 'app.bsky.feed.post', text: 'Hello', createdAt: cts},
    indexedAt: cts,
    labels: vals.map(val => ({src, uri: postUri, val, cts})),
  }) as app.bsky.feed.defs.PostView

describe('label values without a definition', () => {
  it.each(values)('moderatePost ignores the self-label %j', val => {
    expect(moderatePost(post(author, [val]), opts()).causes).toEqual([])
  })

  it.each(values)('moderatePost ignores the author self-label %j', val => {
    expect(moderatePost(post(author, [], [val]), opts()).causes).toEqual([])
  })

  it.each(values)('moderateProfile ignores the self-label %j', val => {
    expect(moderateProfile(profile([val]), opts()).causes).toEqual([])
  })

  it.each(values)('moderatePost ignores the labeler label %j', val => {
    expect(moderatePost(post(labeler, [val]), opts([labeler])).causes).toEqual(
      [],
    )
  })

  it.each(values)('lookupLabelValueDefinition has none for %j', val => {
    expect(lookupLabelValueDefinition(val, undefined)).toBeUndefined()
    expect(lookupLabelValueDefinition(val, [])).toBeUndefined()
  })

  it.each(values)('getDefinition falls back to a no-op for %j', val => {
    const def = getDefinition({}, {src: author, uri: postUri, val, cts})
    expect(def).toMatchObject({
      identifier: val,
      definedBy: author,
      defaultSetting: 'ignore',
    })
  })
})

describe('defined label values', () => {
  it('still resolves global definitions', () => {
    expect(lookupLabelValueDefinition('porn', undefined)?.identifier).toBe(
      'porn',
    )
    expect(
      getDefinition({}, {src: author, uri: postUri, val: 'porn', cts})
        .identifier,
    ).toBe('porn')
    expect(moderatePost(post(author, ['porn']), opts()).causes).toHaveLength(1)
  })
})
