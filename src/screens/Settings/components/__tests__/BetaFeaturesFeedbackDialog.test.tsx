import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {BetaFeaturesFeedbackDialog} from '#/screens/Settings/components/BetaFeaturesFeedbackDialog'

jest.mock('@tanstack/react-query', () => ({
  useMutation: () => ({mutate: jest.fn(), isPending: false}),
}))
jest.mock('#/logger', () => ({logger: {error: jest.fn()}}))
jest.mock('#/logger/sentry/lib', () => ({Sentry: {}}))
jest.mock('#/state/session', () => ({useSession: () => ({})}))
jest.mock('#/analytics', () => ({useAnalytics: () => ({metric: jest.fn()})}))
jest.mock('#/env', () => ({IS_WEB: false, IS_NATIVE: true}))
jest.mock('#/lib/constants', () => ({
  HITSLOP_20: 20,
  MAX_GRAPHEME_LENGTH: 300,
}))
jest.mock('#/alf', () => {
  const {StyleSheet: styles} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    atoms: new Proxy({}, {get: () => ({fontSize: 16})}),
    useTheme: () => ({
      name: 'light',
      atoms: new Proxy({}, {get: () => ({color: '#000', borderColor: '#ccc'})}),
      palette: {primary_500: '#00f', contrast_500: '#888'},
    }),
    useAlf: () => ({fonts: {family: 'system', scaleMultiplier: 1}}),
    flatten: styles.flatten,
    applyFonts: () => {},
    platform: () => undefined,
    web: () => undefined,
  }
})
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Button', () => {
  const {Text, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Button: View, ButtonText: Text}
})
jest.mock('#/components/Select', () => ({}))
jest.mock('#/components/Toast', () => ({show: jest.fn()}))
jest.mock('#/components/Dialog', () => {
  const Container = ({children}: {children: React.ReactNode}) => children
  return {
    Outer: Container,
    ScrollableInner: Container,
    Handle: () => null,
    Close: () => null,
    useDialogContext: () => ({close: jest.fn()}),
    Input: jest.requireActual<typeof import('#/components/forms/TextField')>(
      '#/components/forms/TextField',
    ).Input,
  }
})
jest.mock('react-native-progress', () => ({
  Circle: () => null,
  Pie: () => null,
}))

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderDialog() {
  render(
    <I18nProvider i18n={i18n}>
      <BetaFeaturesFeedbackDialog
        control={{
          id: 'test',
          ref: {current: null},
          open: jest.fn(),
          close: jest.fn(),
        }}
        betaFeatures={[
          {key: 'atmosphere_screen:enable', name: 'Atmosphere Screen'},
        ]}
      />
    </I18nProvider>,
  )
}

describe('BetaFeaturesFeedbackDialog', () => {
  it('caps feedback at 300 characters', () => {
    renderDialog()
    const input = screen.getByLabelText('Share your thoughts…')
    expect(input.props.maxLength).toBe(300)

    fireEvent.changeText(input, 'x'.repeat(310))
    expect(input.props.value).toHaveLength(300)
  })

  it('labels the remaining count for screen readers, including the singular case', () => {
    renderDialog()
    const input = screen.getByLabelText('Share your thoughts…')
    expect(
      screen.getByLabelText('300 characters remaining').props.accessible,
    ).toBe(true)

    fireEvent.changeText(input, 'x'.repeat(299))
    expect(
      screen.getByLabelText('1 character remaining').props.accessible,
    ).toBe(true)

    fireEvent.changeText(input, 'x'.repeat(300))
    expect(
      screen.getByLabelText('0 characters remaining').props.accessible,
    ).toBe(true)
  })
})
