import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render} from '@testing-library/react-native'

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
      AtmosphereScreenEnable: 'AtmosphereScreenEnable',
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
jest.mock('./ActivityTab', () => {
  const {Pressable, Text, View} = jest.requireActual('react-native')
  return {
    ActivityTab: ({onPressSeeMoreApps}: {onPressSeeMoreApps?: () => void}) => (
      <View testID="activityFeedTab">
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
jest.mock('#/components/FeedbackDialog', () => {
  const Dialog = jest.requireMock<typeof import('#/components/Dialog')>(
    '#/components/Dialog',
  )
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    FeedbackDialog: ({
      control,
      testID,
      description,
    }: {
      control: import('#/components/Dialog').DialogControlProps
      testID?: string
      description: string
    }) => (
      <Dialog.Outer control={control} testID={testID}>
        <Text>{description}</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel"
          accessibilityHint=""
          onPress={() => control.close()}>
          <Text>Cancel</Text>
        </Pressable>
      </Dialog.Outer>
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
})

describe('AtmosphereScreen', () => {
  it('renders not found when the feature gate is off', () => {
    mockEnabled = false
    const screen = renderScreen()

    expect(screen.getByTestId('notFoundScreen')).toBeTruthy()
    expect(screen.queryByTestId('atmosphereScreen')).toBeNull()
    expect(screen.queryByTestId('atmosphereInfoButton')).toBeNull()
    expect(screen.queryByTestId('atmosphereFeedbackButton')).toBeNull()
    expect(mockMetric).not.toHaveBeenCalled()
  })

  it.each(['Activity', 'Apps'])(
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
    ['Activity', 'combined'],
    ['Apps', 'apps'],
  ])(
    'opens and reopens feedback independently of About from %s',
    (tab, metricTab) => {
      const screen = renderScreen()
      fireEvent.press(screen.getByRole('tab', {name: tab}))

      expect(screen.getAllByTestId('atmosphereFeedbackButton')).toHaveLength(1)
      const feedbackButton = screen.getByRole('button', {
        name: 'Share feedback about the Atmosphere',
      })
      fireEvent.press(feedbackButton)
      expect(screen.getByTestId('atmosphereFeedbackDialog')).toBeTruthy()
      expect(screen.queryByTestId('aboutAtmosphereDialog')).toBeNull()

      fireEvent.press(screen.getByRole('button', {name: 'Cancel'}))
      expect(screen.queryByTestId('atmosphereFeedbackDialog')).toBeNull()
      fireEvent.press(screen.getByTestId('atmosphereInfoButton'))
      expect(screen.getByTestId('aboutAtmosphereDialog')).toBeTruthy()
      expect(screen.queryByTestId('atmosphereFeedbackDialog')).toBeNull()
      fireEvent.press(screen.getByRole('button', {name: 'Got it'}))

      fireEvent.press(feedbackButton)
      expect(screen.getByTestId('atmosphereFeedbackDialog')).toBeTruthy()
      expect(
        mockMetric.mock.calls.filter(
          ([event]) => event === 'atmosphere:feedback:open',
        ),
      ).toEqual([
        ['atmosphere:feedback:open', {tab: metricTab}],
        ['atmosphere:feedback:open', {tab: metricTab}],
      ])
    },
  )

  it('defaults to Activity and switches between tabs', () => {
    const screen = renderScreen()

    expect(
      screen.getAllByRole('tab').map(tab => tab.props.accessibilityLabel),
    ).toEqual(['Activity', 'Apps'])
    expect(
      screen.getByRole('tab', {name: 'Activity'}).props.accessibilityState,
    ).toEqual({selected: true})
    expect(screen.getByTestId('activityFeedTab')).toBeTruthy()

    // Activity's "View all apps" jumps to the Apps tab.
    fireEvent.press(screen.getByRole('button', {name: 'See more apps'}))
    expect(
      screen.getByRole('tab', {name: 'Apps'}).props.accessibilityState,
    ).toEqual({selected: true})
    expect(screen.getByTestId('atmosphereAppsTab')).toBeTruthy()
    expect(screen.queryByTestId('activityFeedTab')).toBeNull()

    fireEvent.press(screen.getByRole('tab', {name: 'Activity'}))
    expect(screen.getByTestId('activityFeedTab')).toBeTruthy()

    expect(
      mockMetric.mock.calls
        .filter(([event]) => event === 'atmosphere:tab:displayed')
        .map(([, payload]) => payload),
    ).toEqual([
      {tab: 'combined', reason: 'focus'},
      {tab: 'apps', previousTab: 'combined', reason: 'seeMoreApps'},
      {tab: 'combined', previousTab: 'apps', reason: 'tap'},
    ])
  })
})
