import {type Client} from '@atproto/lex'
import {QueryClient} from '@tanstack/react-query'

import {
  article,
  danielle,
  debbie,
  everyone,
  profile,
} from '#/screens/Atmosphere/activity/__tests__/fixtures'
import {app} from '#/lexicons'
import {preloadAuthorBanners} from '../authorBanners'

jest.mock('#/state/queries/profile', () => ({
  RQKEY: (did: string) => ['profile', did],
}))

const call = jest.fn<
  Promise<{profiles: ReturnType<typeof detailed>[]}>,
  [unknown, {actors: string[]}, unknown?]
>()
const client = {call} as unknown as Client

function detailed(did: string) {
  return {did, handle: 'someone.test', banner: `https://cdn.test/${did}`}
}

beforeEach(() => {
  call.mockReset()
  call.mockImplementation((_endpoint, {actors}) =>
    Promise.resolve({profiles: actors.map(detailed)}),
  )
})

it('caches the authors of articles without an image, in one request', async () => {
  const queryClient = new QueryClient()
  await preloadAuthorBanners({
    views: [
      article('a.leaflet.pub', {associatedProfiles: [debbie]}),
      article('b.leaflet.pub', {associatedProfiles: [debbie]}),
      article('c.leaflet.pub', {associatedProfiles: [danielle]}),
      article('d.leaflet.pub', {
        associatedProfiles: [everyone[2]],
        image: 'https://cdn.test/cover.jpg',
      }),
    ],
    client,
    queryClient,
  })

  expect(call).toHaveBeenCalledTimes(1)
  expect(call).toHaveBeenCalledWith(
    app.bsky.actor.getProfiles,
    {actors: [debbie.did, danielle.did]},
    expect.anything(),
  )
  expect(queryClient.getQueryData(['profile', debbie.did])).toEqual(
    detailed(debbie.did),
  )
})

it('skips cached authors and batches the rest 25 at a time', async () => {
  const queryClient = new QueryClient()
  queryClient.setQueryData(['profile', debbie.did], detailed(debbie.did))
  const authors = Array.from({length: 30}, (_, i) =>
    profile(`author${i}.example.com`),
  )
  await preloadAuthorBanners({
    views: [debbie, ...authors].map((author, i) =>
      article(`${i}.leaflet.pub`, {associatedProfiles: [author]}),
    ),
    client,
    queryClient,
  })

  expect(call.mock.calls.map(([, {actors}]) => actors.length)).toEqual([25, 5])
  expect(call.mock.calls.flatMap(([, {actors}]) => actors)).not.toContain(
    debbie.did,
  )
})

it('leaves the cards to fetch their own authors if the request fails', async () => {
  const queryClient = new QueryClient()
  call.mockRejectedValue(new Error('offline'))
  await expect(
    preloadAuthorBanners({
      views: [article('a.leaflet.pub', {associatedProfiles: [debbie]})],
      client,
      queryClient,
    }),
  ).resolves.toBeUndefined()
  expect(queryClient.getQueryData(['profile', debbie.did])).toBeUndefined()
})
