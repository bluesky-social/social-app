import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render} from '@testing-library/react-native'

import {BetaFeaturesFeedbackDialog} from '#/screens/Settings/components/BetaFeaturesFeedbackDialog'
import {AtmosphereScreen} from './index'

type ChildrenProps = {children?: React.ReactNode; testID?: string}

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  tokens: {borderRadius: {md: 12}},
  utils: {rgbToHex: () => '#000000'},
  web: (styles: object) => styles,
  useBreakpoints: () => ({gtPhone: true}),
  useTheme: () => ({
    atoms: {
      border_contrast_low: {},
      text: {color: '#111111'},
      text_inverted: {color: '#ffffff'},
      text_contrast_medium: {color: '#667788'},
      text_link: {color: '#0a7aff'},
      bg: {backgroundColor: '#ffffff'},
    },
    palette: {
      primary_100: '#CCE1FF',
      primary_600: '#0059D6',
      primary_500: '#006aff',
      primary_800: '#004299',
      positive_500: '#168a45',
    },
  }),
}))
let mockEnabled = true
const mockMetric = jest.fn()
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({
    metric: mockMetric,
    features: {
      enabled: () => mockEnabled,
      AtmosphereScreenEnable: 'atmosphere_screen:enable',
    },
  }),
}))
jest.mock('@react-navigation/native', () => {
  const {useEffect} = jest.requireActual<typeof import('react')>('react')
  return {
    // Focused once on mount, like the real one with a stable callback
    useFocusEffect: (effect: React.EffectCallback) =>
      useEffect(effect, [effect]),
  }
})
jest.mock('#/view/screens/NotFound', () => {
  const {View} = jest.requireActual('react-native')
  return {NotFoundScreen: () => <View testID="notFoundScreen" />}
})
jest.mock('./FollowingTab', () => {
  const {View} = jest.requireActual('react-native')
  return {FollowingTab: () => <View testID="followingTab" />}
})
jest.mock('./DiscoverTab', () => {
  const {Pressable, Text, View} = jest.requireActual('react-native')
  return {
    DiscoverTab: ({onPressSeeMoreApps}: {onPressSeeMoreApps?: () => void}) => (
      <View testID="discoverTab">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="See more apps"
          accessibilityHint=""
          onPress={onPressSeeMoreApps}>
          <Text>See more</Text>
        </Pressable>
      </View>
    ),
  }
})
jest.mock('./AppsTab', () => {
  const {View} = jest.requireActual('react-native')
  return {AtmosphereAppsTab: () => <View testID="atmosphereAppsTab" />}
})
jest.mock('#/view/com/pager/Pager', () => {
  const React = jest.requireActual<typeof import('react')>('react')
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Pager: ({
      children,
      initialPage = 0,
      renderTabBar,
      onTabPressed,
      onPageSelected,
      testID,
      ref,
    }: React.PropsWithChildren<{
      initialPage?: number
      onTabPressed?: (index: number) => void
      onPageSelected?: (index: number) => void
      renderTabBar: (props: {
        selectedPage: number
        onSelect: (index: number) => void
        dragProgress: {value: number}
        dragState: {value: 'idle'}
      }) => React.ReactNode
      testID?: string
      ref?: React.Ref<{setPage: (index: number) => void}>
    }>) => {
      const [selectedPage, setSelectedPage] = React.useState(initialPage)
      const setPage = (index: number) => {
        setSelectedPage(index)
        onPageSelected?.(index)
      }
      React.useImperativeHandle(ref, () => ({setPage}))
      const pages = React.Children.toArray(children)
      const onSelect = (index: number) => {
        onTabPressed?.(index)
        setPage(index)
      }
      return (
        <View testID={testID}>
          {renderTabBar({
            selectedPage,
            onSelect,
            dragProgress: {value: selectedPage},
            dragState: {value: 'idle'},
          })}
          {pages[selectedPage]}
        </View>
      )
    },
  }
})
jest.mock('#/view/com/pager/TabBar', () => {
  const {Pressable, Text, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    TabBar: ({
      items,
      onSelect,
      selectedPage,
      testID,
    }: {
      items: string[]
      onSelect?: (index: number) => void
      selectedPage: number
      testID?: string
    }) => (
      <View testID={testID}>
        {items.map((item, index) => (
          <Pressable
            key={item}
            accessibilityHint=""
            accessibilityLabel={item}
            accessibilityRole="tab"
            accessibilityState={{selected: selectedPage === index}}
            onPress={() => onSelect?.(index)}>
            <Text>{item}</Text>
          </Pressable>
        ))}
      </View>
    ),
  }
})
jest.mock('#/components/Layout', () => {
  const {Text, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Screen: ({children, testID}: ChildrenProps) => (
      <View testID={testID}>{children}</View>
    ),
    Center: ({children}: ChildrenProps) => <View>{children}</View>,
    Header: {
      Outer: ({children}: ChildrenProps) => <>{children}</>,
      BackButton: () => null,
      Content: ({children}: ChildrenProps) => <>{children}</>,
      TitleText: ({children}: ChildrenProps) => <Text>{children}</Text>,
      Slot: ({children}: ChildrenProps) => <>{children}</>,
    },
  }
})
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})

jest.mock('#/components/Button', () => {
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Button: ({
      children,
      testID,
      label,
      onPress,
    }: ChildrenProps & {label: string; onPress: () => void}) => (
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint=""
        onPress={onPress}>
        {children}
      </Pressable>
    ),
    ButtonIcon: () => null,
    ButtonText: Text,
  }
})
jest.mock('#/components/Dialog', () => {
  const {useState} = jest.requireActual<typeof import('react')>('react')
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    useDialogControl: () => {
      const [isOpen, setIsOpen] = useState(false)
      return {
        isOpen,
        open: () => setIsOpen(true),
        close: () => setIsOpen(false),
      }
    },
    Outer: ({
      control,
      children,
      testID,
    }: ChildrenProps & {control: {isOpen: boolean}}) =>
      control.isOpen ? <View testID={testID}>{children}</View> : null,
    Handle: () => null,
    ScrollableInner: ({children}: ChildrenProps) => <>{children}</>,
    Close: () => null,
  }
})
jest.mock('#/screens/Settings/components/BetaFeaturesFeedbackDialog', () => {
  const {Outer} = jest.requireMock<typeof import('#/components/Dialog')>(
    '#/components/Dialog',
  )
  return {
    BetaFeaturesFeedbackDialog: jest.fn(
      ({
        control,
      }: {
        control: import('#/components/Dialog').DialogControlProps
      }) => <Outer control={control} testID="atmosphereFeedbackDialog" />,
    ),
  }
})
jest.mock('expo-image', () => ({Image: () => null}))

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderScreen() {
  return render(
    <I18nProvider i18n={i18n}>
      <AtmosphereScreen
        route={{key: 'Atmosphere', name: 'Atmosphere'}}
        navigation={{} as never}
      />
    </I18nProvider>,
  )
}

beforeEach(() => {
  mockEnabled = true
  mockMetric.mockClear()
  jest.mocked(BetaFeaturesFeedbackDialog).mockClear()
})

describe('AtmosphereScreen', () => {
  it('renders not found when the feature gate is off', () => {
    mockEnabled = false
    const screen = renderScreen()

    expect(screen.getByTestId('notFoundScreen')).toBeTruthy()
    expect(screen.queryByTestId('atmosphereScreen')).toBeNull()
    expect(screen.queryByTestId('atmosphereInfoButton')).toBeNull()
    expect(screen.queryByTestId('atmosphereFeedbackButton')).toBeNull()
    expect(BetaFeaturesFeedbackDialog).not.toHaveBeenCalled()
    expect(mockMetric).not.toHaveBeenCalled()
  })

  it.each(['Following', 'Discover', 'Apps'])(
    'opens, closes, and reopens the existing About dialog from %s',
    tab => {
      const screen = renderScreen()
      fireEvent.press(screen.getByRole('tab', {name: tab}))

      expect(screen.getAllByTestId('atmosphereInfoButton')).toHaveLength(1)
      expect(screen.queryByTestId('aboutAtmosphereDialog')).toBeNull()
      expect(screen.queryByText('Discover the Atmosphere')).toBeNull()

      const infoButton = screen.getByRole('button', {
        name: 'About the Atmosphere',
      })
      fireEvent.press(infoButton)
      expect(screen.getByTestId('aboutAtmosphereDialog')).toBeTruthy()
      expect(screen.getByText('What is the Atmosphere?')).toBeTruthy()

      fireEvent.press(screen.getByRole('button', {name: 'Got it'}))
      expect(screen.queryByTestId('aboutAtmosphereDialog')).toBeNull()

      fireEvent.press(infoButton)
      expect(screen.getByTestId('aboutAtmosphereDialog')).toBeTruthy()
      expect(
        mockMetric.mock.calls.filter(
          ([event]) => event === 'atmosphere:info:press',
        ),
      ).toEqual([
        ['atmosphere:info:press', {}],
        ['atmosphere:info:press', {}],
      ])
    },
  )

  it.each([
    ['Following', 'following'],
    ['Discover', 'discover'],
    ['Apps', 'apps'],
  ])('opens beta feedback locked to Atmosphere from %s', (tab, metricTab) => {
    const screen = renderScreen()
    fireEvent.press(screen.getByRole('tab', {name: tab}))
    expect(screen.queryByTestId('atmosphereFeedbackDialog')).toBeNull()

    fireEvent.press(screen.getByTestId('atmosphereFeedbackButton'))
    expect(screen.getByTestId('atmosphereFeedbackDialog')).toBeTruthy()
    expect(screen.queryByTestId('aboutAtmosphereDialog')).toBeNull()
    expect(
      jest
        .mocked(BetaFeaturesFeedbackDialog)
        .mock.lastCall?.[0].betaFeatures.map(feature => feature.key),
    ).toEqual(['atmosphere_screen:enable'])
    expect(mockMetric).toHaveBeenCalledWith('atmosphere:feedback:open', {
      tab: metricTab,
    })
    expect(mockMetric).toHaveBeenCalledWith('betaFeatures:feedback:open', {
      betaFeatureKeys: ['atmosphere_screen:enable'],
    })
  })

  it('defaults to Following and switches between tabs', () => {
    const screen = renderScreen()

    expect(
      screen.getAllByRole('tab').map(tab => tab.props.accessibilityLabel),
    ).toEqual(['Following', 'Discover', 'Apps'])
    expect(
      screen.getByRole('tab', {name: 'Following'}).props.accessibilityState,
    ).toEqual({selected: true})
    expect(screen.getByTestId('followingTab')).toBeTruthy()

    fireEvent.press(screen.getByRole('tab', {name: 'Discover'}))
    expect(screen.getByTestId('discoverTab')).toBeTruthy()
    expect(screen.queryByTestId('followingTab')).toBeNull()

    // Discover's "View all apps" jumps to the Apps tab.
    fireEvent.press(screen.getByRole('button', {name: 'See more apps'}))
    expect(
      screen.getByRole('tab', {name: 'Apps'}).props.accessibilityState,
    ).toEqual({selected: true})
    expect(screen.getByTestId('atmosphereAppsTab')).toBeTruthy()
    expect(screen.queryByTestId('discoverTab')).toBeNull()

    fireEvent.press(screen.getByRole('tab', {name: 'Following'}))
    expect(screen.getByTestId('followingTab')).toBeTruthy()

    expect(
      mockMetric.mock.calls
        .filter(([event]) => event === 'atmosphere:tab:displayed')
        .map(([, payload]) => payload),
    ).toEqual([
      {tab: 'following', reason: 'focus'},
      {tab: 'discover', previousTab: 'following', reason: 'tap'},
      {tab: 'apps', previousTab: 'discover', reason: 'seeMoreApps'},
      {tab: 'following', previousTab: 'apps', reason: 'tap'},
    ])
  })
})
