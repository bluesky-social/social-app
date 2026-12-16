import {AtUri} from '@atproto/syntax'

import {embedViewRecordToPostView} from '#/state/queries/util'
import {type app} from '#/lexicons'
import type * as bsky from '#/types/bsky'
import {SnapshotTable} from './SnapshotTable'

export type Snapshots = {
  posts: SnapshotTable<app.bsky.feed.defs.PostView>
  profiles: SnapshotTable<bsky.profile.AnyProfileView>
  /** handle -> did, for URIs and routes that use a handle. */
  handles: Map<string, string>
}

export function createSnapshots(): Snapshots {
  return {
    posts: new SnapshotTable({
      // Quoted posts (built from embed records) come without counts.
      completeness: post => (post.likeCount != null ? 1 : 0),
    }),
    profiles: new SnapshotTable({
      completeness: profile =>
        'followersCount' in profile ? 2 : 'description' in profile ? 1 : 0,
    }),
    handles: new Map(),
  }
}

/**
 * Called for every object a query fetches (see trackFetchedAt). Duck-typed
 * because responses don't reliably carry `$type`.
 */
export function ingest(snapshots: Snapshots, value: object) {
  if (isPostView(value)) {
    snapshots.posts.put(value.uri, value)
  } else if (isViewRecord(value)) {
    snapshots.posts.put(value.uri, embedViewRecordToPostView(value))
  } else if (isProfileView(value)) {
    ingestProfile(snapshots, value)
  }
}

export function ingestProfile(
  snapshots: Snapshots,
  profile: bsky.profile.AnyProfileView,
) {
  const stored = snapshots.profiles.put(profile.did, profile)
  const {handles} = snapshots
  handles.delete(stored.handle)
  handles.set(stored.handle, stored.did)
  if (handles.size > HANDLES_LIMIT) {
    const oldest = handles.keys().next().value
    if (oldest !== undefined) handles.delete(oldest)
  }
}

const HANDLES_LIMIT = 2000

/*
 * Handles move between accounts, so a mapping only counts while the stored
 * profile for that DID still has the handle.
 */
function resolveHandle(snapshots: Snapshots, handle: string) {
  const did = snapshots.handles.get(handle)
  if (!did) return undefined
  return snapshots.profiles.get(did)?.handle === handle ? did : undefined
}

export function getPostSnapshot(snapshots: Snapshots, uri: string) {
  let urip: AtUri
  try {
    urip = new AtUri(uri)
  } catch {
    return undefined
  }
  if (!urip.host.startsWith('did:')) {
    const did = resolveHandle(snapshots, urip.host)
    if (!did) return undefined
    urip.host = did as typeof urip.host
  }
  return snapshots.posts.get(urip.toString())
}

export function getProfileSnapshot(snapshots: Snapshots, didOrHandle: string) {
  const did = didOrHandle.startsWith('did:')
    ? didOrHandle
    : resolveHandle(snapshots, didOrHandle)
  return did ? snapshots.profiles.get(did) : undefined
}

function isPostView(v: object): v is app.bsky.feed.defs.PostView {
  const post = v as Partial<app.bsky.feed.defs.PostView>
  return (
    typeof post.uri === 'string' &&
    typeof post.cid === 'string' &&
    typeof post.indexedAt === 'string' &&
    'record' in post &&
    typeof post.author?.did === 'string'
  )
}

function isViewRecord(v: object): v is app.bsky.embed.record.ViewRecord {
  const record = v as Partial<app.bsky.embed.record.ViewRecord>
  return (
    typeof record.uri === 'string' &&
    typeof record.cid === 'string' &&
    typeof record.indexedAt === 'string' &&
    'value' in record &&
    typeof record.author?.did === 'string' &&
    // only quoted posts, not quoted lists, feeds etc.
    record.uri.includes('/app.bsky.feed.post/')
  )
}

function isProfileView(v: object): v is bsky.profile.AnyProfileView {
  const profile = v as Partial<bsky.profile.AnyProfileView>
  return (
    typeof profile.did === 'string' &&
    profile.did.startsWith('did:') &&
    typeof profile.handle === 'string'
  )
}
