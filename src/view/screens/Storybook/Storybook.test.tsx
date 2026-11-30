import {render, screen} from '@testing-library/react-native'

import Storybook from '#/view/screens/Storybook/Storybook'
import {router} from '#/routes'

const mockLoadedStories: string[] = []
const mockIsWeb = false

jest.mock('#/env', () => ({
  get IS_WEB() {
    return mockIsWeb
  },
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({palette: {white: '#fff'}}),
}))
jest.mock('#/components/Layout', () => {
  const {View, Text} = jest.requireActual('react-native')
  return {
    Content: View,
    Header: {
      Outer: View,
      Content: View,
      BackButton: () => null,
      TitleText: Text,
      Slot: View,
    },
  }
})
jest.mock('#/components/Typography', () => {
  const {Text} = jest.requireActual('react-native')
  return {H2: Text, Text}
})
jest.mock('#/components/Link', () => {
  const {View} = jest.requireActual('react-native')
  return {InlineLinkText: View}
})
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/view/screens/Storybook/ThemeMenu', () => ({
  ThemeMenu: () => null,
}))
jest.mock('#/view/screens/Storybook/Buttons', () => {
  const {View} = jest.requireActual('react-native')
  mockLoadedStories.push('buttons')
  return {Buttons: () => <View testID="buttonsStory" />}
})
jest.mock('#/view/screens/Storybook/Forms', () => {
  const {View} = jest.requireActual('react-native')
  mockLoadedStories.push('forms')
  return {Forms: () => <View testID="formsStory" />}
})
jest.mock('#/screens/E2E/SharedPreferencesTesterScreen', () => {
  const {View} = jest.requireActual('react-native')
  mockLoadedStories.push('shared-preferences')
  return {SharedPreferencesTester: () => <View testID="setStringBtn" />}
})

it('shows grouped links without importing any stories', () => {
  render(<Storybook />)
  expect(screen.getByText('Storybook')).toBeTruthy()
  expect(screen.getByText('Screens & patterns')).toBeTruthy()
  expect(screen.queryByTestId('storybookSelectedStory')).toBeNull()
  expect(mockLoadedStories).toEqual([])
  expect(screen.getByTestId('storybookLink-native-splash').props.to).toEqual({
    screen: 'Debug',
    params: {story: 'native-splash'},
  })
})

it('loads only the story in the URL and responds to route changes', async () => {
  const {rerender} = render(<Storybook storyId="buttons" />)
  expect(screen.getAllByText('Buttons')).toHaveLength(1)
  expect(screen.queryByTestId('storybookContents')).toBeNull()
  expect(screen.getByLabelText('Loading story')).toBeTruthy()
  await screen.findByTestId('buttonsStory')
  expect(mockLoadedStories).toEqual(['buttons'])
  expect(screen.queryByTestId('storybookBackToContents')).toBeNull()
  expect(screen.queryByTestId('storybookScrollToTop')).toBeNull()

  rerender(<Storybook storyId="forms" />)
  expect(screen.getAllByText('Forms')).toHaveLength(1)
  expect(screen.queryByTestId('storybookContents')).toBeNull()
  expect(screen.getByLabelText('Loading story')).toBeTruthy()
  await screen.findByTestId('formsStory')
  expect(screen.queryByTestId('buttonsStory')).toBeNull()
  expect(mockLoadedStories).toEqual(['buttons', 'forms'])
})

it.each(['unknown', 'toString'])('handles an unknown story: %s', storyId => {
  render(<Storybook storyId={storyId} />)
  expect(
    screen.getByText(`Unknown story “${storyId}”. Choose a story below.`),
  ).toBeTruthy()
  expect(screen.queryByTestId('storybookSelectedStory')).toBeNull()
})

it('links directly to the shared preferences controls', async () => {
  expect(router.matchPath('/sys/debug?story=shared-preferences')).toEqual([
    'Debug',
    {story: 'shared-preferences'},
  ])
  expect(router.matchName('Debug')?.build({story: 'shared-preferences'})).toBe(
    '/sys/debug?story=shared-preferences',
  )
  render(<Storybook storyId="shared-preferences" />)
  await screen.findByTestId('setStringBtn')
  expect(screen.queryByTestId('sharedPrefsTestOpenBtn')).toBeNull()
})
