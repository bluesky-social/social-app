import {setupI18n} from '@lingui/core'
import {msg} from '@lingui/core/macro'
import {I18nProvider} from '@lingui/react'
import {act, render, screen} from '@testing-library/react-native'

import {RecommendationHeader} from '../RecommendationHeader'

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({})}),
    palette: {primary_500: '#0085ff'},
  }),
  utils: {alpha: (color: string) => color},
}))
jest.mock('#/components/icons/Sparkle', () => ({
  Sparkle_Stroke2_Corner0_Rounded_Filled: () => null,
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})

function setup(
  feedContext?: string,
  contentType: 'article' | 'gallery' = 'article',
) {
  const i18n = setupI18n({locale: 'en', messages: {en: {}}})
  render(
    <I18nProvider i18n={i18n}>
      <RecommendationHeader
        contentType={contentType}
        feedContext={feedContext}
      />
    </I18nProvider>,
  )
  return i18n
}

it.each([
  ['atmosphere_following', 'Based on people you follow'],
  ['atmosphere_friends', 'Based on people you interact with'],
  ['atmosphere_popfriends', 'Popular with people you interact with'],
  ['atmosphere_like_neighbors', 'Popular with people who like what you like'],
  ['standard_site:en', 'Popular in the Atmosphere'],
  ['grain:fr', 'Popular in the Atmosphere'],
  ['standard_site', 'Popular in the Atmosphere'],
  [
    'standard_site_topics:en:photography',
    'Based on your interest in Photography',
  ],
  ['standard_site_topics:fr:dev', 'Based on your interest in Software Dev'],
  ['standard_site_topics:en:unknown-topic', 'Based on your interests'],
  ['standard_site_topics:en:constructor', 'Based on your interests'],
  ['standard_site_topics:en:__proto__', 'Based on your interests'],
  ['standard_site_topics:en:', 'Based on your interests'],
  ['standard_site_topics:en', 'Based on your interests'],
  ['standard_site_topics', 'Based on your interests'],
])('renders the reason for %s', (feedContext, reason) => {
  setup(feedContext)
  expect(screen.getByTestId('recommendationHeader')).toHaveTextContent(
    `Recommended article${reason}`,
  )
})

it.each([
  undefined,
  '',
  'unknown:en:photography',
  'standard_site_topics_extra',
])('omits the reason for %s', feedContext => {
  setup(feedContext)
  expect(screen.getByTestId('recommendationHeader')).toHaveTextContent(
    /^Recommended article$/,
  )
})

it.each([
  {feedContext: undefined, label: 'Recommended gallery'},
  {
    feedContext: 'grain:en',
    label: 'Recommended galleryPopular in the Atmosphere',
  },
])('labels a gallery with context $feedContext', ({feedContext, label}) => {
  setup(feedContext, 'gallery')

  expect(screen.getByTestId('recommendationHeader')).toHaveTextContent(label)
})

it('updates the translated topic with the viewer language, not the content language', () => {
  const i18n = setup('standard_site_topics:de:photography')
  expect(screen.getByTestId('recommendationHeader')).toHaveTextContent(
    'Recommended articleBased on your interest in Photography',
  )

  act(() => {
    i18n.loadAndActivate({
      locale: 'es',
      messages: {[msg`Photography`.id]: 'Fotografía'},
    })
  })

  expect(screen.getByTestId('recommendationHeader')).toHaveTextContent(
    'Recommended articleBased on your interest in Fotografía',
  )
})
