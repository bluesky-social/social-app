import {type DidString} from '@atproto/syntax'
import {QueryClient, QueryClientProvider, useQuery} from '@tanstack/react-query'
import {act, renderHook, waitFor} from '@testing-library/react-native'

import {useEnhancer} from '#/lib/enhance'
import {type EnhanceActions, EnhanceActionsContext} from '#/lib/enhance/actions'
import {sanitizeHandle} from '#/lib/strings/handles'
import {updateProfileShadow} from '#/state/cache/profile-shadow'
import {getEntityStore} from '#/state/entities'
import {getFetchedAt} from '#/state/entities/fetchedAt'
import {type app} from '#/lexicons'

jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))

const actions = {
  followProfile: jest.fn(() => Promise.resolve('at://follow')),
} as unknown as EnhanceActions

const FOLLOW = 'at://did:plc:me/app.bsky.graph.follow/1'

function profileView(did: DidString): app.bsky.actor.defs.ProfileViewDetailed {
  return {did, handle: `${did.slice(8)}.test`, viewer: {}}
}

function setup(profiles: app.bsky.actor.defs.ProfileViewDetailed[]) {
  const queryClient = new QueryClient()
  // as createQueryClient does, so fetch times are tracked from the start
  getEntityStore(queryClient)
  queryClient.setQueryData(['profiles'], profiles)
  const wrapper = ({children}: {children: React.ReactNode}) => (
    <QueryClientProvider client={queryClient}>
      <EnhanceActionsContext value={actions}>{children}</EnhanceActionsContext>
    </QueryClientProvider>
  )
  const hook = renderHook(
    () => {
      const enhance = useEnhancer()
      return useQuery({
        queryKey: ['profiles'],
        queryFn: () => profiles,
        staleTime: Infinity,
        select: enhance.profiles,
      })
    },
    {wrapper},
  )
  return {queryClient, ...hook}
}

describe('useEnhancer', () => {
  it('applies shadows inside select, keeping unchanged profiles identical', async () => {
    const {queryClient, result} = setup([
      profileView('did:plc:alice'),
      profileView('did:plc:bob'),
    ])
    await waitFor(() => expect(result.current.data).toHaveLength(2))
    const [alice, bob] = result.current.data!

    act(() => {
      updateProfileShadow(queryClient, 'did:plc:alice', {followingUri: FOLLOW})
    })

    const [nextAlice, nextBob] = result.current.data!
    expect(nextAlice).not.toBe(alice)
    expect(nextAlice.viewer?.following).toBe(FOLLOW)
    expect(nextBob).toBe(bob)
  })

  it('enhances a profile passed in as a prop, in place of a shadow hook', () => {
    const queryClient = new QueryClient()
    getEntityStore(queryClient)
    const raw = profileView('did:plc:alice')
    const wrapper = ({children}: {children: React.ReactNode}) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    )
    const {result} = renderHook(() => useEnhancer().profile(raw), {wrapper})
    const before = result.current
    expect(before.viewer?.following).toBeUndefined()

    act(() => {
      updateProfileShadow(queryClient, 'did:plc:alice', {followingUri: FOLLOW})
    })

    expect(result.current).not.toBe(before)
    expect(result.current.viewer?.following).toBe(FOLLOW)
  })

  it('ignores writes to profiles it never handed out', async () => {
    const {queryClient, result} = setup([profileView('did:plc:alice')])
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    const before = result.current.data

    act(() => {
      updateProfileShadow(queryClient, 'did:plc:carol', {muted: true})
    })

    expect(result.current.data).toBe(before)
  })

  it('exposes display fields and actions', async () => {
    const {result} = setup([profileView('did:plc:alice')])
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    const [alice] = result.current.data!

    expect(alice.display.handle).toBe(sanitizeHandle('alice.test', '@'))
    expect(alice.display.name).toBe('alice.test')
    expect(Object.keys({...alice})).toEqual(['did', 'handle', 'viewer'])
    const spread = {...alice}
    // @ts-expect-error spreading drops the methods, and the type agrees
    expect(spread.follow).toBeUndefined()
    // so a shadow hook given the enhanced profile releases the same fields
    expect(getFetchedAt(alice)).toBeDefined()
    await alice.follow({logContext: 'ProfileCard'})
    expect(actions.followProfile).toHaveBeenCalledWith(
      expect.objectContaining({did: 'did:plc:alice'}),
      {logContext: 'ProfileCard'},
    )
  })
})
