import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {render as baseRender, screen} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {PublicationCover} from '../PublicationCover'

const mockThemes: string[] = []
const mockSubscribeButton = jest.fn((_props: object) => null)

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    name: 'light',
    atoms: new Proxy({}, {get: () => ({color: '#111111'})}),
  }),
  ThemeProvider: ({
    theme,
    children,
  }: {
    theme: string
    children: React.ReactNode
  }) => {
    mockThemes.push(theme)
    return children
  },
  utils: {alpha: (color: string) => color},
}))
jest.mock('#/env', () => ({IS_NATIVE: false}))
jest.mock('#/lib/haptics', () => ({
  useHaptics: () => ({tap: jest.fn(), longPress: jest.fn()}),
}))
jest.mock('#/lib/sharing', () => ({shareUrl: jest.fn()}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/view/com/util/UserAvatar', () => ({
  PreviewableUserAvatar: () => null,
}))
jest.mock('#/components/Link', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const {createElement} = jest.requireActual<typeof import('react')>('react')
  const MockLink = ({
    children,
    testID,
  }: {
    children: React.ReactNode
    testID?: string
  }) => createElement(View, {testID}, children)
  return {Link: MockLink, InlineLinkText: MockLink}
})
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/atmosphere/AppName', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    AppName: ({app}: {app: {name: string}}) => <Text>{app.name}</Text>,
  }
})
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
jest.mock('#/components/atmosphere/StandardSite/PublicationCard', () => ({
  getPublicationAuthor: (view: {associatedProfiles?: object[]}) =>
    view.associatedProfiles?.[0],
  SubscribeButton: (props: object) => mockSubscribeButton(props),
  Subscribers: () => null,
}))
jest.mock('#/components/atmosphere/StandardSite/PublicationIcon', () => ({
  PublicationIcon: () => null,
}))
jest.mock('#/components/atmosphere/useCardAuthorPress', () => ({
  useCardAuthorPress: () => () => {},
}))
jest.mock('#/components/icons/Newspaper', () => ({
  Newspaper_Stroke2_Corner2_Rounded: () => null,
}))

i18n.loadAndActivate({locale: 'en', messages: {}})
const render = (ui: React.ReactElement) =>
  baseRender(<I18nProvider i18n={i18n}>{ui}</I18nProvider>)

const view = {
  uri: 'https://example.com',
  title: 'Publication',
  description: 'About it',
} satisfies app.bsky.embed.external.ViewArticlePublication

const author = {
  did: 'did:plc:author',
  handle: 'riley.test',
  displayName: 'Riley',
} satisfies app.bsky.actor.defs.ProfileViewBasic

/** A dark accent with light text, as a publication would set it. */
const theme = {accent: '#142878', accentForeground: '#ffffff'}

beforeEach(() => {
  jest.clearAllMocks()
  mockThemes.length = 0
})

it('reads name, description and author, with an inverted subscribe button', () => {
  render(<PublicationCover view={{...view, associatedProfiles: [author]}} />)

  expect(screen.getByTestId('publicationCoverTitle')).toHaveTextContent(
    'Publication',
  )
  expect(screen.getByText('About it')).toBeTruthy()
  expect(screen.getByTestId('publicationCoverAuthor')).toHaveTextContent(
    'Riley',
  )
  expect(screen.getByText(/@riley\.test/)).toBeTruthy()
  expect(mockSubscribeButton).toHaveBeenCalledWith(
    expect.objectContaining({inverted: true}),
  )
  expect(mockThemes).toEqual(['light'])
})

it('takes the publication colors when they are legible', () => {
  render(<PublicationCover view={{...view, theme}} />)

  expect(screen.getByTestId('publicationCover')).toHaveStyle({
    backgroundColor: theme.accent,
  })
  /* Light text on the accent, so the controls use the dark theme. */
  expect(mockThemes).toEqual(['dark'])
})

it('shows the logo only when the publication has one', () => {
  const {rerender} = render(<PublicationCover view={view} />)
  expect(screen.queryByTestId('publicationCoverIcon')).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover
        view={{...view, logo: 'https://example.com/logo.png'}}
      />
    </I18nProvider>,
  )
  expect(screen.getByTestId('publicationCoverIcon')).toBeTruthy()
})

it('names the app, or labels the card when the app is not known', () => {
  const {rerender} = render(
    <PublicationCover view={{...view, providerId: 'pckt.blog'}} />,
  )
  expect(screen.getByText(/on\s*pckt/)).toBeTruthy()
  expect(screen.queryByTestId('publicationCoverLabel')).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover view={view} />
    </I18nProvider>,
  )
  expect(screen.getByTestId('publicationCoverLabel')).toHaveTextContent(
    'Publication',
  )
})
