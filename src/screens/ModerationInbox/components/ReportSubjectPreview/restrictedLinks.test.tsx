import {AtUri} from '@atproto/syntax'
import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {render} from '@testing-library/react-native'

import {PostSubjectPreview} from './PostSubjectPreview'
import {PreviewContent} from './PreviewContent'

let mockStatus: string | undefined
const mockUri = 'at://did:plc:aaaaaaaaaaaaaaaaaaaaaaaa/app.bsky.feed.post/abc'
const mockRecord = {
  $type: 'app.bsky.feed.post',
  text: 'Example post',
  createdAt: '2026-12-01T00:00:00.000Z',
}

jest.mock('#/state/session', () => ({
  useSession: () => ({
    currentAccount: {
      did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
      status: mockStatus,
    },
    hasSession: true,
  }),
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => ({}),
}))
jest.mock('#/state/queries/post', () => ({
  usePostQuery: () => ({
    data: {cid: 'cid', record: mockRecord},
    isSuccess: true,
    isPending: false,
  }),
}))
jest.mock('#/state/queries/profile', () => ({
  useProfileQuery: () => ({data: undefined}),
}))
jest.mock('@bsky/sdk/moderation', () => ({
  moderatePost: () => ({ui: () => undefined}),
  moderateProfile: () => ({ui: () => undefined}),
}))
jest.mock('#/types/bsky', () => ({
  matches: (_type: unknown, value: unknown) => !!value,
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({atoms: {text_contrast_medium: {}}}),
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Button', () => ({
  ButtonText:
    jest.requireActual<typeof import('react-native')>('react-native').Text,
}))
jest.mock('#/components/Link', () => ({
  Link: ({children, testID}: {children: React.ReactNode; testID: string}) => {
    const {Text} =
      jest.requireActual<typeof import('react-native')>('react-native')
    return <Text testID={testID}>{children}</Text>
  },
}))
jest.mock('#/components/Loader', () => ({Loader: () => null}))
jest.mock('#/components/moderation/ContentHider', () => ({
  ContentHider: ({children}: {children: React.ReactNode}) => <>{children}</>,
}))
jest.mock('#/components/moderation/PostAlerts', () => ({
  PostAlerts: () => null,
}))

beforeEach(() => {
  mockStatus = undefined
  i18n.loadAndActivate({locale: 'en', messages: {}})
})

it('hides preview links for taken-down accounts while retaining the preview', () => {
  const screen = render(
    <PreviewContent
      testID="preview"
      title="Account preview"
      to={{screen: 'Profile', params: {name: 'alice.test'}}}
      openLabel="Open account"
    />,
  )
  expect(screen.getByTestId('previewOpen')).toBeTruthy()

  mockStatus = 'takendown'
  screen.rerender(
    <PreviewContent
      testID="preview"
      title="Account preview"
      to={{screen: 'Profile', params: {name: 'alice.test'}}}
      openLabel="Open account"
    />,
  )
  expect(screen.getByText('Account preview')).toBeTruthy()
  expect(screen.queryByTestId('previewOpen')).toBeNull()
})

it('hides the post link for taken-down accounts while retaining the post', () => {
  const preview = () => (
    <I18nProvider i18n={i18n}>
      <PostSubjectPreview
        report={{
          subject: {
            $type: 'com.atproto.repo.strongRef',
            uri: mockUri,
            cid: 'cid',
          },
          record: mockRecord,
        }}
        uri={new AtUri(mockUri)}
        subjectLabel="Post"
      />
    </I18nProvider>
  )
  const screen = render(preview())
  expect(screen.getByTestId('moderationInboxOpenPost')).toBeTruthy()

  mockStatus = 'takendown'
  screen.rerender(preview())
  expect(screen.getByText('“Example post”')).toBeTruthy()
  expect(screen.queryByTestId('moderationInboxOpenPost')).toBeNull()
})
