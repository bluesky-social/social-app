import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {
  render as baseRender,
  screen,
  within,
} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {PublicationCover} from '../PublicationCover'

const mockThemes: string[] = []
const mockSubscribeButton = jest.fn((_props: object) => null)

jest.mock('#/alf', () => ({
  /* Every atom carries a font size, since the card reads the name's. */
  atoms: new Proxy({}, {get: () => ({fontSize: 18})}),
  useAlf: () => ({fonts: {scaleMultiplier: 1}}),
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
  UserAvatar: () => null,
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
const mockSubscriberDetails = jest.fn(() => '')
const mockMenu = jest.fn((_props: object) => null)
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: (props: object) => mockMenu(props),
}))
jest.mock('#/components/atmosphere/AppName', () => ({
  AppName: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/components/atmosphere/providers', () => ({
  getAtmosphereProvider: (id?: string) =>
    id ? {name: 'pckt', Icon: () => null} : undefined,
}))
jest.mock('#/components/atmosphere/StandardSite/PublicationCard', () => ({
  getPublicationAuthor: (view: {associatedProfiles?: object[]}) =>
    view.associatedProfiles?.[0],
  SubscribeButton: (props: object) => mockSubscribeButton(props),
  useSubscriberDetails: () => mockSubscriberDetails(),
  useSubscriberProfiles: (view: {subscribers?: object[]}) =>
    view.subscribers ?? [],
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

/** A deep, muted accent with light text, which the card shows as published. */
const theme = {accent: '#1f2a52', accentForeground: '#ffffff'}

beforeEach(() => {
  jest.clearAllMocks()
  mockSubscriberDetails.mockReturnValue('')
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
  /* The handle is left to the profile, to keep the card quiet. */
  expect(screen.queryByText(/@riley\.test/)).toBeNull()
  expect(mockSubscribeButton).toHaveBeenCalledWith(
    expect.objectContaining({inverted: true}),
  )
  /* The menu is the card's only way to report the publication. */
  expect(mockMenu).toHaveBeenCalledWith(
    expect.objectContaining({type: 'publication'}),
  )
  expect(mockThemes).toEqual(['light'])
})

it('puts the subscriber count after the author, or alone without one', () => {
  mockSubscriberDetails.mockReturnValue('31 subscribers')
  const {rerender} = render(
    <PublicationCover view={{...view, associatedProfiles: [author]}} />,
  )
  expect(screen.getByText(/Riley · 31 subscribers/)).toBeTruthy()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover view={view} />
    </I18nProvider>,
  )
  expect(screen.getByText('31 subscribers')).toBeTruthy()
})

it('takes the publication colors when they are legible', () => {
  render(<PublicationCover view={{...view, theme}} />)

  expect(screen.getByTestId('publicationCover')).toHaveStyle({
    backgroundColor: theme.accent,
  })
  /* The button swaps the two colors. */
  expect(mockSubscribeButton).toHaveBeenCalledWith(
    expect.objectContaining({
      colors: {background: theme.accentForeground, foreground: theme.accent},
    }),
  )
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

it('shows the mark of the app, or of a publication when it is not known', () => {
  const {rerender} = render(
    <PublicationCover view={{...view, providerId: 'pckt.blog'}} />,
  )
  /* Just the app's mark and name, as on article cards. */
  expect(screen.getByTestId('publicationCoverApp')).toHaveTextContent('pckt')
  expect(screen.getByTestId('publicationCoverApp')).not.toHaveTextContent(
    /on\s*pckt/,
  )
  expect(screen.queryByTestId('publicationCoverLabel')).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover view={view} />
    </I18nProvider>,
  )
  expect(screen.queryByTestId('publicationCoverApp')).toBeNull()
  expect(screen.getByTestId('publicationCoverLabel')).toHaveTextContent(
    'Publication',
  )
})

it('keeps the author beside the logo and the description below', () => {
  render(
    <PublicationCover
      view={{
        ...view,
        logo: 'https://example.com/logo.png',
        associatedProfiles: [author],
      }}
    />,
  )
  const beside = within(screen.getByTestId('publicationCoverText'))

  expect(beside.getByTestId('publicationCoverAuthor')).toBeTruthy()
  expect(beside.queryByTestId('publicationCoverDescription')).toBeNull()
  expect(screen.getByTestId('publicationCoverDescription')).toBeTruthy()
})

it('clusters subscribers in the corner when there are a few', () => {
  const {rerender} = render(
    <PublicationCover view={{...view, subscribers: [author]}} />,
  )
  expect(screen.queryByTestId('publicationCoverSubscribers')).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover
        view={{
          ...view,
          subscribers: [author, {...author, did: 'did:plc:other'}],
        }}
      />
    </I18nProvider>,
  )
  expect(
    screen.getByTestId('publicationCoverSubscribers', {
      includeHiddenElements: true,
    }),
  ).toBeTruthy()
})
