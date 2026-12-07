import {createRef} from 'react'
import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {act, fireEvent, render, waitFor} from '@testing-library/react-native'

import {Sentry} from '#/logger/sentry/lib'
import {AtmosphereFeedbackDialog} from '#/screens/Atmosphere/components/AtmosphereFeedbackDialog'
import {BetaFeaturesFeedbackDialog} from '#/screens/Settings/components/BetaFeaturesFeedbackDialog'
import {
  type DialogControlProps,
  type DialogControlRefProps,
} from '#/components/Dialog'
import {FeedbackDialog} from '#/components/FeedbackDialog'
import * as Toast from '#/components/Toast'

const mockMetric = jest.fn()
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/logger', () => ({logger: {error: jest.fn()}}))
jest.mock('#/logger/sentry/lib', () => ({
  Sentry: {getClient: jest.fn(), captureFeedback: jest.fn()},
}))
jest.mock('#/state/session', () => ({
  useSession: () => ({currentAccount: {handle: 'alice.test'}}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({atoms: {}}),
  web: (style: object) => style,
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Toast', () => ({show: jest.fn()}))
jest.mock('#/components/Button', () => {
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Button: ({label, ...props}: {label: string}) => (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint=""
        {...props}
      />
    ),
    ButtonText: Text,
  }
})
jest.mock('#/components/Dialog', () => {
  const {useImperativeHandle, useState} =
    jest.requireActual<typeof import('react')>('react')
  const {TextInput, View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Outer: ({
      control,
      children,
      onClose,
      testID,
    }: {
      control: DialogControlProps
      children: React.ReactNode
      onClose?: () => void
      testID?: string
    }) => {
      const [isOpen, setIsOpen] = useState(false)
      useImperativeHandle(control.ref, () => ({
        open: () => setIsOpen(true),
        close: (callback?: () => void) => {
          setIsOpen(false)
          onClose?.()
          callback?.()
        },
      }))
      return isOpen ? <View testID={testID}>{children}</View> : null
    },
    Handle: () => null,
    Close: () => null,
    ScrollableInner: ({children}: {children: React.ReactNode}) => (
      <>{children}</>
    ),
    Input: ({label, ...props}: {label: string}) => (
      <TextInput accessibilityLabel={label} accessibilityHint="" {...props} />
    ),
  }
})
jest.mock('#/components/Select', () => {
  const {createContext, useContext} =
    jest.requireActual<typeof import('react')>('react')
  const {Pressable, Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const Context = createContext<{
    value?: string
    onValueChange?: (value: string) => void
    disabled?: boolean
  }>({})
  return {
    Root: ({children, ...props}: {children: React.ReactNode}) => (
      <Context.Provider value={props}>{children}</Context.Provider>
    ),
    Trigger: ({label}: {label: string}) => <Text>{label}</Text>,
    Content: ({items}: {items: {label: string; value: string}[]}) => {
      const {value, onValueChange, disabled} = useContext(Context)
      return items.map(item => (
        <Pressable
          key={item.value}
          accessibilityRole="radio"
          accessibilityLabel={item.label}
          accessibilityHint=""
          accessibilityState={{checked: value === item.value, disabled}}
          disabled={disabled}
          onPress={() => onValueChange?.(item.value)}>
          <Text>{item.label}</Text>
        </Pressable>
      ))
    },
  }
})

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderDialog(
  component: (control: DialogControlProps) => React.ReactNode,
) {
  const ref = createRef<DialogControlRefProps>()
  const control: DialogControlProps = {
    id: 'feedback',
    ref,
    open: () => ref.current?.open(),
    close: callback => ref.current?.close(callback),
  }
  const queryClient = new QueryClient({
    defaultOptions: {mutations: {retry: false}},
  })
  const screen = render(
    <I18nProvider i18n={i18n}>
      <QueryClientProvider client={queryClient}>
        {component(control)}
      </QueryClientProvider>
    </I18nProvider>,
  )
  act(() => control.open())
  return {...screen, control}
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(Sentry.getClient).mockReturnValue({
    getOptions: () => ({enabled: true}),
  } as ReturnType<typeof Sentry.getClient>)
  jest.mocked(Sentry.captureFeedback).mockReset()
})

it('validates, limits, and trims feedback, attaching only per-submission metadata', async () => {
  const onSuccess = jest.fn()
  const screen = renderDialog(control => (
    <FeedbackDialog
      control={control}
      source="anotherFeature"
      title="Feedback"
      description="Tell us what you think"
      tags={{topic: 'example'}}
      contexts={{example: {entryPoint: 'header'}}}
      onSuccess={onSuccess}
    />
  ))
  const submit = screen.getByRole('button', {name: 'Submit'})
  const input = screen.getByTestId('feedbackInput')
  expect(submit).toBeDisabled()
  fireEvent.changeText(input, '   ')
  expect(submit).toBeDisabled()

  fireEvent.changeText(input, 'x'.repeat(310))
  expect(input.props.value).toHaveLength(300)
  expect(screen.getByLabelText('0 characters remaining')).toBeTruthy()

  fireEvent.changeText(input, '  Useful feedback  ')
  fireEvent.press(submit)
  await waitFor(() =>
    expect(onSuccess).toHaveBeenCalledWith({feedbackLength: 15}),
  )
  expect(Sentry.captureFeedback).toHaveBeenCalledTimes(1)
  expect(Sentry.captureFeedback).toHaveBeenCalledWith(
    {name: 'alice.test', message: 'Useful feedback'},
    {
      captureContext: {
        tags: {topic: 'example', feedbackSource: 'anotherFeature'},
        contexts: {example: {entryPoint: 'header'}},
      },
    },
  )
  expect(Toast.show).toHaveBeenCalledWith('Thanks for your feedback!')

  act(() => screen.control.open())
  expect(screen.getByTestId('feedbackInput').props.value).toBe('')
})

it.each(['disabled', 'throws'])(
  'retains feedback and reports an error when Sentry %s',
  async failure => {
    if (failure === 'disabled') {
      jest.mocked(Sentry.getClient).mockReturnValue(undefined)
    } else {
      jest.mocked(Sentry.captureFeedback).mockImplementation(() => {
        throw new Error('Capture failed')
      })
    }
    const onSuccess = jest.fn()
    const screen = renderDialog(control => (
      <FeedbackDialog
        control={control}
        source="example"
        title="Feedback"
        description="Tell us what you think"
        onSuccess={onSuccess}
      />
    ))
    fireEvent.changeText(
      screen.getByTestId('feedbackInput'),
      'Keep my feedback',
    )
    fireEvent.press(screen.getByRole('button', {name: 'Submit'}))
    await waitFor(() =>
      expect(Toast.show).toHaveBeenCalledWith(
        'Something went wrong, please try again.',
        {type: 'error'},
      ),
    )
    expect(onSuccess).not.toHaveBeenCalled()
    expect(screen.getByTestId('feedbackInput').props.value).toBe(
      'Keep my feedback',
    )
    expect(screen.getByRole('button', {name: 'Submit'})).not.toBeDisabled()
    if (failure === 'disabled')
      expect(Sentry.captureFeedback).not.toHaveBeenCalled()
  },
)

it('requires a beta feature selection only when there are multiple features', async () => {
  const screen = renderDialog(control => (
    <BetaFeaturesFeedbackDialog
      control={control}
      betaFeatures={[
        {key: 'first', name: 'First feature'},
        {key: 'second', name: 'Second feature'},
      ]}
    />
  ))
  fireEvent.changeText(screen.getByTestId('feedbackInput'), 'Beta feedback')
  expect(screen.getByRole('button', {name: 'Submit'})).toBeDisabled()
  fireEvent.press(screen.getByRole('radio', {name: 'Second feature'}))
  fireEvent.press(screen.getByRole('button', {name: 'Submit'}))
  await waitFor(() =>
    expect(mockMetric).toHaveBeenCalledWith('betaFeatures:feedback:submit', {
      betaFeatureKeys: ['second'],
      feedbackLength: 13,
    }),
  )
  expect(Sentry.captureFeedback).toHaveBeenCalledWith(
    {name: 'alice.test', message: 'Beta feedback'},
    {
      captureContext: {
        tags: {feedbackSource: 'betaFeatures', betaFeature: 'second'},
        contexts: {betaFeatures: {keys: ['first', 'second']}},
      },
    },
  )
  act(() => screen.control.open())
  expect(screen.getByRole('radio', {name: 'Second feature'})).not.toBeChecked()
  expect(screen.getByTestId('feedbackInput').props.value).toBe('')
})

it('automatically selects a lone beta feature without a picker', async () => {
  const screen = renderDialog(control => (
    <BetaFeaturesFeedbackDialog
      control={control}
      betaFeatures={[{key: 'only', name: 'Only feature'}]}
    />
  ))
  expect(screen.queryByText('Select a beta feature')).toBeNull()
  fireEvent.changeText(screen.getByTestId('feedbackInput'), 'Hello')
  fireEvent.press(screen.getByRole('button', {name: 'Submit'}))
  await waitFor(() =>
    expect(Sentry.captureFeedback).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        captureContext: expect.objectContaining({
          tags: {feedbackSource: 'betaFeatures', betaFeature: 'only'},
        }),
      }),
    ),
  )
})

it('does not allow beta feedback without an available feature', () => {
  const screen = renderDialog(control => (
    <BetaFeaturesFeedbackDialog control={control} betaFeatures={[]} />
  ))
  fireEvent.changeText(screen.getByTestId('feedbackInput'), 'Hello')
  expect(screen.getByRole('button', {name: 'Submit'})).toBeDisabled()
})

it('keeps Atmosphere metadata separate from beta features and resets on cancel', async () => {
  const screen = renderDialog(control => (
    <AtmosphereFeedbackDialog control={control} tab="apps" />
  ))
  expect(screen.queryByText('Select a beta feature')).toBeNull()
  fireEvent.changeText(screen.getByTestId('feedbackInput'), 'Discard this')
  fireEvent.press(screen.getByRole('button', {name: 'Cancel'}))
  expect(Sentry.captureFeedback).not.toHaveBeenCalled()
  act(() => screen.control.open())
  expect(screen.getByTestId('feedbackInput').props.value).toBe('')

  fireEvent.changeText(
    screen.getByTestId('feedbackInput'),
    'Atmosphere feedback',
  )
  fireEvent.press(screen.getByRole('button', {name: 'Submit'}))
  await waitFor(() =>
    expect(mockMetric).toHaveBeenCalledWith('atmosphere:feedback:submit', {
      tab: 'apps',
      feedbackLength: 19,
    }),
  )
  expect(Sentry.captureFeedback).toHaveBeenCalledWith(
    {name: 'alice.test', message: 'Atmosphere feedback'},
    {
      captureContext: {
        tags: {feedbackSource: 'atmosphere'},
        contexts: {atmosphere: {tab: 'apps', entryPoint: 'screen-header'}},
      },
    },
  )
})
