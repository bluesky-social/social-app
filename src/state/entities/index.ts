import {type QueryClient, useQueryClient} from '@tanstack/react-query'

import {type PostShadow} from '#/state/cache/post-shadow'
import {type ProfileShadow} from '#/state/cache/profile-shadow'
import {trackFetchedAt} from './fetchedAt'
import {ShadowTable} from './ShadowTable'

export type EntityStore = {
  posts: ShadowTable<PostShadow>
  profiles: ShadowTable<ProfileShadow>
}

/*
 * Scoped to the QueryClient, which is already scoped to the account (see
 * QueryProvider), so one account's likes never leak onto another's posts.
 */
const stores = new WeakMap<QueryClient, EntityStore>()

export function getEntityStore(queryClient: QueryClient): EntityStore {
  let store = stores.get(queryClient)
  if (!store) {
    trackFetchedAt(queryClient)
    store = {posts: new ShadowTable(), profiles: new ShadowTable()}
    stores.set(queryClient, store)
  }
  return store
}

export function useEntityStore() {
  return getEntityStore(useQueryClient())
}
