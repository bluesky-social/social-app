import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {fireEvent, render, waitFor} from '@testing-library/react-native'

import {Deactivated} from './Deactivated'

const DID = 'did:plc:ewvi7nxzyoun6zhxrhs64oiz'
const mockAccount = {
  did: DID,
  handle: 'alice.bsky.social',
  service: 'https://bsky.social/',
  status: 'deactivated',
}
const mockResolve = jest.fn()
const mockRequestSwitchToAccount = jest.fn()
let mockShowLoggedOut = false

jest.mock('#/state/queries/pds-detection', () => ({
  RQKEY: (id: string) => ['pds-detection', id],
  resolvePdsForIdentifier: (id: string) => mockResolve(id),
}))
jest.mock('#/state/session', () => ({
  usePdsClient: () => ({call: jest.fn()}),
  useSession: () => ({currentAccount: mockAccount, accounts: [mockAccount]}),
  useSessionApi: () => ({}),
}))
jest.mock('#/state/shell/logged-out', () => ({
  useLoggedOutView: () => ({showLoggedOut: mockShowLoggedOut}),
  useLoggedOutViewControls: () => ({
    setShowLoggedOut: jest.fn(),
    requestSwitchToAccount: mockRequestSwitchToAccount,
  }),
}))
jest.mock('#/lib/hooks/useAccountSwitcher', () => ({
  useAccountSwitcher: () => ({}),
}))
jest.mock('#/view/com/auth/LoggedOut', () => ({
  LoggedOut: () => {
    const {Text} =
      jest.requireActual<typeof import('react-native')>('react-native')
    return <Text>Login form</Text>
  },
}))
jest.mock('#/Navigation', () => ({
  RoutesContainer: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('@bsky.app/react-native-uitextview', () => ({
  UITextView:
    jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('@bsky.app/bottom-sheet', () => ({BottomSheetOutlet: () => null}))
jest.mock('#/components/dialogs/InAppBrowserConsent', () => ({
  InAppBrowserConsentDialog: () => null,
}))
jest.mock('#/components/Portal', () => ({Outlet: () => null}))
jest.mock('#/components/AccountList', () => ({AccountList: () => null}))
jest.mock('#/components/Layout', () => ({
  Content: ({children}: {children: React.ReactNode}) => children,
}))
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/view/icons/Logo', () => ({Logo: () => null}))

function renderScreen() {
  i18n.loadAndActivate({locale: 'en', messages: {}})
  const queryClient = new QueryClient({
    defaultOptions: {queries: {retry: false, gcTime: Infinity}},
  })
  return render(
    <QueryClientProvider client={queryClient}>
      <I18nProvider i18n={i18n}>
        <Deactivated />
      </I18nProvider>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  mockShowLoggedOut = false
  mockResolve.mockReset()
  mockRequestSwitchToAccount.mockReset()
})

it('sends a moved account to sign in to its new host', async () => {
  mockResolve.mockResolvedValue({
    did: DID,
    pdsUrl: 'https://pds.example.com',
    handle: 'alice.example.com',
  })
  const screen = renderScreen()
  await waitFor(() => screen.getByText('Your account has moved'))
  expect(screen.queryByText('Yes, reactivate my account')).toBeNull()

  fireEvent.press(screen.getByLabelText('Sign in to pds.example.com'))
  expect(mockRequestSwitchToAccount).toHaveBeenCalledWith({
    requestedAccount: DID,
    login: {
      service: 'https://pds.example.com',
      identifier: 'alice.example.com',
    },
  })
})

it('offers reactivation to an account that has not moved', async () => {
  mockResolve.mockResolvedValue({
    did: DID,
    pdsUrl: 'https://morel.us-east.host.bsky.network',
    handle: 'alice.bsky.social',
  })
  const screen = renderScreen()
  await waitFor(() => screen.getByText('Yes, reactivate my account'))
  expect(screen.queryByText('Your account has moved')).toBeNull()
})

it('offers reactivation when the DID document cannot be fetched', async () => {
  mockResolve.mockRejectedValue(new Error('Network request failed'))
  const screen = renderScreen()
  await waitFor(() => screen.getByText('Yes, reactivate my account'))
})

it('shows the login form when it is requested', () => {
  mockShowLoggedOut = true
  mockResolve.mockResolvedValue(null)
  expect(renderScreen().getByText('Login form')).toBeTruthy()
})
