import {type Client} from '@atproto/lex'
import {nanoid} from 'nanoid/non-secure'

import {getDeviceName} from '#/lib/deviceName'
import {getErrorStatus, matchXrpcError} from '#/lib/xrpc-error'
import {getDeviceId} from '#/analytics/identifiers'
import {draftMediaStorage} from '#/features/composer/drafts/draftMediaStorage'
import {serializeDraft} from '#/features/composer/drafts/serializeDraft'
import {
  type DraftMediaStorage,
  type DraftSaveErrorCode,
  type DraftSaveResult,
} from '#/features/composer/drafts/types'
import {waitForDraftIndex} from '#/features/composer/drafts/waitForDraftIndex'
import {type ThreadStore} from '#/features/composer/hooks'
import {isDefiniteRejection} from '#/features/composer/isDefiniteRejection'
import {getMediaItems} from '#/features/composer/store/media'
import {type ThreadState} from '#/features/composer/store/types'
import {type CompressedVideoLease} from '#/features/composer/store/uploads/workers'
import {app} from '#/lexicons'

/**
 * Saves one composer session's drafts. Create it with the store, before any
 * edit: a store opened from a draft owns that draft's local media, and only
 * media the saver owns is ever deleted.
 *
 * Saves run one at a time, in call order. Each one:
 * 1. Captures the composition and its content revision.
 * 2. Converts it (`serializeDraft`), failing before any side effect if a
 *    draft can't hold it.
 * 3. Stores new media copies under new paths, so nothing existing is touched.
 * 4. Creates or updates the draft on the server.
 * 5. Acknowledges the save on the store, which adopts the draft ID but stays
 *    dirty if the composition changed meanwhile.
 * 6. Deletes owned media the saved draft no longer uses, unless the
 *    composition still does (an edited image keeps its original's copy).
 * 7. Waits, for up to about five seconds, for the drafts index to list the
 *    saved contents (`waitForDraftIndex`), so a drafts list refreshed after
 *    the save doesn't reopen a stale version whose media may be gone. A
 *    save the index hasn't shown yet still succeeds: failing it would invite
 *    a retry that duplicates a new draft.
 *
 * A rejected save deletes its new copies. An uncertain one keeps them, since
 * the server may now reference them; a later save of the same draft cleans
 * them up, and copies for an uncertain new draft are never deleted. Saving
 * again after an uncertain create may create a duplicate draft.
 */
export function createDraftSaver({
  store,
  client,
  defaultLanguages,
  storage = draftMediaStorage,
  deviceId = getDeviceId(),
  deviceName = getDeviceName(),
  createId = nanoid,
}: {
  store: Pick<
    ThreadStore,
    | 'getState'
    | 'getContentRevision'
    | 'acknowledgeDraftSave'
    | 'leaseCompressedVideoFile'
  >
  /** The account's authenticated AppView client, which serves drafts. */
  client: Client
  /** Fallback when no post has a language; see `serializeDraft`. */
  defaultLanguages: readonly string[]
  storage?: DraftMediaStorage
  deviceId?: string
  deviceName?: string
  createId?: () => string
}) {
  /** Stored copies this session may delete: its draft's, and its own. */
  const initial = store.getState()
  let ownedRefs = new Set(initial.draftId ? localRefs({state: initial}) : [])
  let queue: Promise<unknown> = Promise.resolve()

  async function runSave(): Promise<DraftSaveResult> {
    const state = store.getState()
    const revision = store.getContentRevision()
    const fail = (code: DraftSaveErrorCode, cause?: unknown) => ({
      ok: false as const,
      error: {code, cause},
    })

    /* Lease before any await, so a removed video can't delete its file. */
    const leases = leaseVideoFiles({state})
    try {
      const storedRefs = new Set<string>()
      for (const ref of localRefs({state})) {
        if (await storage.exists(ref)) storedRefs.add(ref)
      }
      const serialized = serializeDraft({
        state,
        defaultLanguages,
        deviceId,
        deviceName,
        storedRefs,
        videoFiles: new Map(
          [...leases].map(([mediaId, lease]) => [
            mediaId,
            {uri: lease.video.uri, mimeType: lease.video.mimeType},
          ]),
        ),
        createId,
      })
      if (!serialized.ok) return serialized
      const {draft, copies, refs, savedMedia} = serialized.value

      const staged: string[] = []
      try {
        for (const copy of copies) {
          await storage.save(copy.localRefPath, copy.sourceUri)
          staged.push(copy.localRefPath)
        }
      } catch (cause) {
        await removeQuietly({refs: staged})
        return fail('media-save-failed', cause)
      }

      let draftId = state.draftId
      try {
        if (draftId) {
          await client.call(app.bsky.draft.updateDraft, {
            draft: {id: draftId, draft},
          })
        } else {
          draftId = (await client.call(app.bsky.draft.createDraft, {draft})).id
        }
      } catch (cause) {
        if (isDefiniteRejection(getErrorStatus(cause))) {
          await removeQuietly({refs: staged})
          return fail(
            matchXrpcError(cause, app.bsky.draft.createDraft) ===
              'DraftLimitReached'
              ? 'draft-limit-reached'
              : 'save-rejected',
            cause,
          )
        }
        if (state.draftId) for (const ref of staged) ownedRefs.add(ref)
        return fail('save-uncertain', cause)
      }

      store.acknowledgeDraftSave({draftId, revision, savedMedia})
      const saved = new Set(refs)
      const live = new Set(localRefs({state: store.getState()}))
      const unused = [...ownedRefs].filter(
        ref => !saved.has(ref) && !live.has(ref),
      )
      ownedRefs = new Set([
        ...refs,
        ...[...ownedRefs].filter(ref => live.has(ref)),
      ])
      await removeQuietly({refs: unused})
      await waitForDraftIndex({client, draftId, draft})
      return {ok: true, draftId}
    } finally {
      for (const lease of leases.values()) lease.release()
    }
  }

  /**
   * Native compressed output files for the composition's videos, skipping
   * any the OS or a cache clear has deleted.
   */
  function leaseVideoFiles({state}: {state: ThreadState}) {
    const leases = new Map<string, CompressedVideoLease>()
    for (const post of Object.values(state.posts)) {
      for (const item of getMediaItems({media: post.attachments.media})) {
        if (item.kind !== 'video') continue
        const lease = store.leaseCompressedVideoFile({mediaId: item.id})
        if (!lease) continue
        if (storage.fileExists(lease.video.uri)) {
          leases.set(item.id, lease)
        } else {
          lease.invalidate()
          lease.release()
        }
      }
    }
    return leases
  }

  async function removeQuietly({refs}: {refs: string[]}) {
    for (const ref of refs) {
      try {
        await storage.remove(ref)
      } catch {
        /* A leftover copy only wastes space; it must not fail the save. */
      }
    }
  }

  return {
    /** Queues a save of the composition as it is when the save starts. */
    save(): Promise<DraftSaveResult> {
      const result = queue.then(runSave)
      queue = result.catch(() => {})
      return result
    },
  }
}

/** Every stored copy the composition refers to, including edited originals. */
function localRefs({state}: {state: ThreadState}): string[] {
  const refs: string[] = []
  for (const post of Object.values(state.posts)) {
    for (const item of getMediaItems({media: post.attachments.media})) {
      if (item.kind === 'gif') continue
      if (item.localRefPath) refs.push(item.localRefPath)
      if (item.kind === 'image' && item.original?.localRefPath) {
        refs.push(item.original.localRefPath)
      }
    }
  }
  return refs
}

export type DraftSaver = ReturnType<typeof createDraftSaver>
