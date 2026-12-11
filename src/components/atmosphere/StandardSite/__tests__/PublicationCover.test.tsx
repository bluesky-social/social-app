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
    atoms: new Proxy(
      {},
      {get: () => ({color: '#111111', backgroundColor: '#1c2736'})},
    ),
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
  utils: {alpha: (color: string, _alpha: number) => color},
}))
jest.mock('#/env', () => ({IS_NATIVE: false}))
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('expo-linear-gradient', () => ({LinearGradient: () => null}))
const mockTint = jest.fn((_uri?: string): string | undefined => undefined)
const mockLatest = jest.fn(
  (_view: unknown, _enabled?: boolean): unknown[] => [],
)
jest.mock('#/components/atmosphere/StandardSite/latestDocuments', () => ({
  useLatestPublicationDocuments: (view: unknown, enabled?: boolean) =>
    mockLatest(view, enabled),
}))
jest.mock('#/components/atmosphere/edgeColor', () => ({
  useImageMainColor: (uri?: string) => mockTint(uri),
}))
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
const mockMenuChip = jest.fn((_chip: unknown) => {})
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: (props: object) => {
    const {useActionChip} = jest.requireActual<
      typeof import('#/components/atmosphere/ActionChips')
    >('#/components/atmosphere/ActionChips')
    mockMenuChip(useActionChip())
    return mockMenu(props)
  },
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
const mockOutboundIcon = jest.fn((_props: object) => null)
jest.mock('#/components/icons/SquareArrowTopRight', () => ({
  SquareArrowTopRight_Stroke2_Corner0_Rounded: (props: object) =>
    mockOutboundIcon(props),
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
  mockTint.mockReturnValue(undefined)
  mockThemes.length = 0
  mockLatest.mockReturnValue([])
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
  /* Without the publisher's colors the card is slate, under white text. */
  expect(screen.getByTestId('publicationCover')).toHaveStyle({
    backgroundColor: '#1c2736',
  })
  expect(mockThemes).toEqual(['dark'])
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
  /* The menu beside it is a chip in the same colors. */
  expect(mockMenuChip).toHaveBeenLastCalledWith(
    expect.objectContaining({
      backgroundColor: theme.accentForeground,
      color: theme.accent,
    }),
  )
  /* Light text on the accent, so the controls use the dark theme. */
  expect(mockThemes).toEqual(['dark'])
})

it('ghosts the logo behind the card only when the publication has one', () => {
  const {rerender} = render(<PublicationCover view={view} />)
  expect(
    screen.queryByTestId('publicationCoverWatermark', {
      includeHiddenElements: true,
    }),
  ).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover
        view={{...view, logo: 'https://example.com/logo.png'}}
      />
    </I18nProvider>,
  )
  expect(
    screen.getByTestId('publicationCoverWatermark', {
      includeHiddenElements: true,
    }),
  ).toBeTruthy()
})

it("fills with the logo's color when the publisher set none that reads", () => {
  mockTint.mockReturnValue('#3b2a6b')
  render(
    <PublicationCover view={{...view, logo: 'https://example.com/logo.png'}} />,
  )
  expect(mockTint).toHaveBeenLastCalledWith('https://example.com/logo.png')
  expect(screen.getByTestId('publicationCover')).toHaveStyle({
    backgroundColor: '#3b2a6b',
  })
  expect(mockSubscribeButton).toHaveBeenCalledWith(
    expect.objectContaining({
      size: 'tiny',
      colors: {background: '#ffffff', foreground: '#3b2a6b'},
    }),
  )
})

it('keeps a light yellow logo color, under dark text', () => {
  mockTint.mockReturnValue('#f2c55c')
  render(
    <PublicationCover view={{...view, logo: 'https://example.com/logo.png'}} />,
  )
  expect(screen.getByTestId('publicationCover')).toHaveStyle({
    backgroundColor: '#f2c55c',
  })
  /* Dark text, so the controls use the light theme. */
  expect(mockThemes).toEqual(['light'])
})

it("doesn't read the logo's color when the publisher's colors are used", () => {
  render(
    <PublicationCover
      view={{...view, theme, logo: 'https://example.com/logo.png'}}
    />,
  )
  expect(mockTint).toHaveBeenLastCalledWith(undefined)
})

it('leads with the author, or the logo when there is no author', () => {
  const logo = 'https://example.com/logo.png'
  const {rerender} = render(
    <PublicationCover view={{...view, logo, associatedProfiles: [author]}} />,
  )
  expect(screen.getByTestId('publicationCoverAuthor')).toBeTruthy()
  expect(screen.queryByTestId('publicationCoverIcon')).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover view={{...view, logo}} />
    </I18nProvider>,
  )
  expect(screen.getByTestId('publicationCoverIcon')).toBeTruthy()
})

it('folds blank lines in the description into one line', () => {
  render(
    <PublicationCover
      view={{...view, description: 'read it like a book\n\nturn pages'}}
    />,
  )
  expect(screen.getByTestId('publicationCoverDescription')).toHaveTextContent(
    'read it like a book turn pages',
  )
})

it('lists the newest articles only when asked to', () => {
  mockLatest.mockImplementation((_view, enabled) =>
    enabled
      ? [
          {
            uri: 'at://did:plc:author/site.standard.document/a',
            title: 'Spring fling',
            publishedAt: '2026-12-10T00:00:00Z',
            url: 'https://example.com/spring',
          },
          {
            uri: 'at://did:plc:author/site.standard.document/b',
            title: 'Wrap-up',
            publishedAt: '2025-12-01T00:00:00Z',
          },
        ]
      : [],
  )
  const {rerender} = render(<PublicationCover view={view} />)
  expect(mockLatest).toHaveBeenLastCalledWith(view, false)
  expect(screen.queryByTestId('publicationCoverLatest')).toBeNull()

  rerender(
    <I18nProvider i18n={i18n}>
      <PublicationCover view={view} showLatestArticles />
    </I18nProvider>,
  )
  const list = screen.getByTestId('publicationCoverLatest')
  expect(list).toHaveTextContent(/Spring fling/)
  expect(list).toHaveTextContent(/Wrap-up/)
  // Only an older year spells out the year.
  expect(list).toHaveTextContent(/2025/)
  expect(list).not.toHaveTextContent(/2026/)
  // Only the row with a link leads with the outbound icon.
  expect(mockOutboundIcon).toHaveBeenCalledTimes(1)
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

it('keeps the author along the top and the description below', () => {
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
