import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {useRoute} from '@react-navigation/native'
import {render, screen} from '@testing-library/react-native'

import {PostTopic} from './PostTopic'

jest.mock('@react-navigation/native', () => ({useRoute: jest.fn()}))
jest.mock('#/alf', () => ({
  atoms: {},
  useTheme: () => ({atoms: {text_contrast_medium: {color: '#666'}}}),
}))
jest.mock('#/components/icons/Arrow', () => ({
  ArrowCornerDownRight_Stroke2_Corner3_Rounded: () => null,
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Link', () => ({
  InlineLinkText: ({
    children,
    label,
  }: {
    children: React.ReactNode
    label: string
  }) => {
    const {Text} =
      jest.requireActual<typeof import('react-native')>('react-native')
    return (
      <Text
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint={undefined}>
        {children}
      </Text>
    )
  },
}))

const i18n = setupI18n({locale: 'en', messages: {en: {}}})

it.each([
  ['TopicFeed', 'cafe\u0301', false],
  ['TopicFeed', 'Designsky', true],
  ['Topic', 'Café', true],
])(
  'shows the expected topic affordance on %s for %s',
  (name, topic, linked) => {
    jest.mocked(useRoute).mockReturnValue({key: name, name, params: {topic}})
    render(
      <I18nProvider i18n={i18n}>
        <PostTopic value="Café" />
      </I18nProvider>,
    )

    expect(screen.getByText('Café')).toBeTruthy()
    expect(!!screen.queryByRole('link', {name: 'View topic Café'})).toBe(linked)
  },
)
