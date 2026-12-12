import {type QueryClient, useQueryClient} from '@tanstack/react-query'

import {type PostShadow} from '#/state/cache/post-shadow'
import {type ProfileShadow} from '#/state/cache/profile-shadow'
import {trackFetchedAt} from './fetchedAt'
import {ShadowTable} from './ShadowTable'
import {createSnapshots, ingest, type Snapshots} from './snapshots'
import {ToggleQueue} from './ToggleQueue'

export type EntityStore = {
  posts: ShadowTable<PostShadow>
  profiles: ShadowTable<ProfileShadow>
  /** One queue per entity and action, e.g. `follow:did:plc:...`. */
  queue<TState>(key: string): ToggleQueue<TState>
  /** The best server copy seen of each post and profile. */
  snapshots: Snapshots
}

/*
 * Scoped to the QueryClient, which is already scoped to the account (see
 * QueryProvider), so one account's likes never leak onto another's posts.
 */
const stores = new WeakMap<QueryClient, EntityStore>()

export function getEntityStore(queryClient: QueryClient): EntityStore {
  let store = stores.get(queryClient)
  if (!store) {
    const snapshots = createSnapshots()
    trackFetchedAt(queryClient, value => ingest(snapshots, value))
    const queues = new Map<string, ToggleQueue<unknown>>()
    store = {
      snapshots,
      posts: new ShadowTable(),
      profiles: new ShadowTable(),
      queue<TState>(key: string) {
        let queue = queues.get(key)
        if (!queue) {
          queue = new ToggleQueue<unknown>()
          queues.set(key, queue)
        }
        return queue as ToggleQueue<TState>
      },
    }
    stores.set(queryClient, store)
  }
  return store
}

export function useEntityStore() {
  return getEntityStore(useQueryClient())
}
