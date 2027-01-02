import {type PropsWithChildren} from 'react'
import {QueryClient, QueryClientProvider} from '@tanstack/react-query'
import {act, renderHook} from '@testing-library/react-native'

import {uploadBlob} from '#/lib/api'
import {useAppviewClient, usePdsClient} from '#/state/session'
import {type app} from '#/lexicons'
import {useProfileUpdateMutation} from '../profile'

jest.mock('#/lib/api', () => ({uploadBlob: jest.fn()}))
jest.mock('#/analytics', () => ({useAnalytics: jest.fn()}))
jest.mock('#/state/cache/profile-shadow', () => ({}))
jest.mock('#/state/userActionHistory', () => ({}))
jest.mock('#/state/session', () => ({
  useAppviewClient: jest.fn(),
  usePdsClient: jest.fn(),
  useSession: jest.fn(),
}))
jest.mock('#/state/queries/post-feed', () => ({}))
jest.mock('#/state/queries/profile-follows', () => ({}))
jest.mock('#/state/queries/unstable-profile-cache', () => ({}))
jest.mock(
  '#/state/queries/verification/useUpdateProfileVerificationCache',
  () => ({useUpdateProfileVerificationCache: () => jest.fn()}),
)
jest.mock('../../shell/progress-guide', () => ({}))
jest.mock('../messages/list-conversations', () => ({}))
jest.mock('../my-blocked-accounts', () => ({}))
jest.mock('../my-muted-accounts', () => ({}))

type Variables = Parameters<
  ReturnType<typeof useProfileUpdateMutation>['mutateAsync']
>[0]

const profile = {
  did: 'did:plc:viewer',
  handle: 'viewer.test',
} as app.bsky.actor.defs.ProfileViewDetailed

const image = {
  path: 'file:///image.jpg',
  mime: 'image/jpeg',
  width: 100,
  height: 100,
  size: 100,
}

const uploadedBlob = {ref: 'new-blob'}

/**
 * Runs the mutation against a stored profile record and returns the record it
 * would save.
 */
async function saveProfile(
  variables: Omit<Variables, 'profile' | 'checkCommitted'>,
) {
  const stored = {
    displayName: 'Viewer',
    avatar: {ref: 'old-avatar'},
    avatarAlt: 'Old avatar alt',
    banner: {ref: 'old-banner'},
    bannerAlt: 'Old banner alt',
  }
  let saved: Record<string, unknown> | undefined
  const pdsClient = {
    call: jest.fn(
      async (
        _method: unknown,
        update: (existing: typeof stored) => Promise<Record<string, unknown>>,
      ) => {
        saved = await update({...stored})
      },
    ),
  }
  jest.mocked(usePdsClient).mockReturnValue(pdsClient as never)
  jest.mocked(useAppviewClient).mockReturnValue({call: jest.fn()} as never)
  const queryClient = new QueryClient({
    defaultOptions: {mutations: {gcTime: Infinity, retry: false}},
  })
  const wrapper = ({children}: PropsWithChildren) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )
  const hook = renderHook(() => useProfileUpdateMutation(), {wrapper})

  await act(async () => {
    await hook.result.current.mutateAsync({
      ...variables,
      profile,
      checkCommitted: () => true,
    })
    // React Query notifies observers on a timer, which must run inside act
    await new Promise(resolve => setTimeout(resolve, 0))
  })

  return saved
}

beforeEach(() => {
  jest.clearAllMocks()
  jest.mocked(uploadBlob).mockResolvedValue({blob: uploadedBlob} as never)
})

describe.each([
  ['avatar', 'avatarAlt', 'newUserAvatar', 'banner', 'bannerAlt'],
  ['banner', 'bannerAlt', 'newUserBanner', 'avatar', 'avatarAlt'],
] as const)(
  'useProfileUpdateMutation %s alt text',
  (field, altField, newImage, otherField, otherAltField) => {
    const untouched = {
      [otherField]: {ref: `old-${otherField}`},
      [otherAltField]: `Old ${otherField} alt`,
    }

    it('is cleared when the image is replaced without new text', async () => {
      const saved = await saveProfile({updates: {}, [newImage]: image})

      expect(saved).toMatchObject({[field]: uploadedBlob, ...untouched})
      expect(saved?.[altField]).toBeUndefined()
    })

    it('is cleared when a function update replaces the image', async () => {
      const saved = await saveProfile({
        updates: existing => existing,
        [newImage]: image,
      })

      expect(saved).toMatchObject({[field]: uploadedBlob, ...untouched})
      expect(saved?.[altField]).toBeUndefined()
    })

    it('is cleared when the image is removed', async () => {
      const saved = await saveProfile({
        updates: {[altField]: 'Ignored text'},
        [newImage]: null,
      })

      expect(saved).toMatchObject(untouched)
      expect(saved?.[field]).toBeUndefined()
      expect(saved?.[altField]).toBeUndefined()
    })

    it('keeps the new text supplied with a replacement image', async () => {
      const saved = await saveProfile({
        updates: {[altField]: 'New alt'},
        [newImage]: image,
      })

      expect(saved).toMatchObject({
        [field]: uploadedBlob,
        [altField]: 'New alt',
        ...untouched,
      })
    })

    it('is kept when the image does not change', async () => {
      const saved = await saveProfile({updates: {displayName: 'Renamed'}})

      expect(saved).toMatchObject({
        [field]: {ref: `old-${field}`},
        [altField]: `Old ${field} alt`,
        ...untouched,
      })
    })
  },
)
