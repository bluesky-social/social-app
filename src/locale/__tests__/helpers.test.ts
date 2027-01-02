import {describe, expect, test} from '@jest/globals'

import {
  isPostLikelyMistagged,
  sanitizeAppLanguageSetting,
} from '#/locale/helpers'
import {AppLanguage} from '#/locale/languages'
import {type app} from '#/lexicons'

test('sanitizeAppLanguageSetting', () => {
  expect(sanitizeAppLanguageSetting('en')).toBe(AppLanguage.en)
  expect(sanitizeAppLanguageSetting('el')).toBe(AppLanguage.el)
  expect(sanitizeAppLanguageSetting('pt-BR')).toBe(AppLanguage.pt_BR)
  expect(sanitizeAppLanguageSetting('hi')).toBe(AppLanguage.hi)
  expect(sanitizeAppLanguageSetting('id')).toBe(AppLanguage.id)
  expect(sanitizeAppLanguageSetting('foo')).toBe(AppLanguage.en)
  expect(sanitizeAppLanguageSetting('en,foo')).toBe(AppLanguage.en)
  expect(sanitizeAppLanguageSetting('foo,en')).toBe(AppLanguage.en)
  expect(sanitizeAppLanguageSetting('vi')).toBe(AppLanguage.vi)
  expect(sanitizeAppLanguageSetting('ne')).toBe(AppLanguage.ne)
})

describe('isPostLikelyMistagged', () => {
  const FINNISH =
    'Epäilen, että huomenna sataa lunta koko päivän, joten pysyn kotona ja luen kirjaa.'
  const ENGLISH =
    'I think it will snow all day tomorrow, so I am staying home to read a book.'
  const GALICIAN =
    'Hoxe vai moi bo día e fomos pasear pola praia cos nenos e co can.'

  function makePost(text: string, langs?: string[]) {
    return {
      record: {
        $type: 'app.bsky.feed.post',
        text,
        langs,
        createdAt: '2027-01-01T00:00:00.000Z',
      },
    } as unknown as app.bsky.feed.defs.PostView
  }

  test('flags text that is clearly not in the declared language', () => {
    expect(isPostLikelyMistagged(makePost(FINNISH, ['en']))).toBe(true)
    expect(isPostLikelyMistagged(makePost(FINNISH, ['en-US']))).toBe(true)
    expect(isPostLikelyMistagged(makePost(ENGLISH, ['fi']))).toBe(true)
  })

  test('accepts correctly tagged text', () => {
    expect(isPostLikelyMistagged(makePost(FINNISH, ['fi']))).toBe(false)
    expect(isPostLikelyMistagged(makePost(ENGLISH, ['en-GB']))).toBe(false)
  })

  test('ignores posts without exactly one declared language', () => {
    expect(isPostLikelyMistagged(makePost(FINNISH))).toBe(false)
    expect(isPostLikelyMistagged(makePost(FINNISH, ['en', 'sv']))).toBe(false)
  })

  test('ignores text that is too short once links and tags are removed', () => {
    expect(isPostLikelyMistagged(makePost('Hyvää huomenta', ['en']))).toBe(
      false,
    )
    expect(
      isPostLikelyMistagged(
        makePost(
          'Hyvää huomenta https://example.com/uutiset/tanaan-sataa-lunta #huomenta',
          ['en'],
        ),
      ),
    ).toBe(false)
  })

  test('trusts tags for languages the model does not know', () => {
    expect(isPostLikelyMistagged(makePost(GALICIAN, ['gl']))).toBe(false)
  })
})
