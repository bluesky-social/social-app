import {type Schema} from './schema'

export type PersistedApi = {
  init(): Promise<void>
  get<K extends keyof Schema>(key: K): Schema[K]
  /**
   * Like {@link get}, but on web forces a fresh synchronous re-read of the
   * backing store before returning (without adopting it as the in-memory
   * state). This exists for the cross-tab expiry-rescue path: a frozen tab may
   * not have processed a queued broadcast yet, so {@link get} can be stale
   * while another tab has already written healthy tokens to storage. On native
   * it is identical to {@link get} (single-instance, no other writer).
   */
  readLatest<K extends keyof Schema>(key: K): Schema[K]
  /**
   * On web, apply any write another tab made that this tab has not handled
   * yet, running its {@link onUpdate} listeners synchronously instead of when
   * the queued broadcast lands. Call it before writing data derived from this
   * tab's view of storage, so a frozen or busy tab does not write stale data
   * over a newer write. A no-op on native.
   */
  syncFromStorage(): void
  write<K extends keyof Schema>(key: K, value: Schema[K]): Promise<void>
  onUpdate<K extends keyof Schema>(
    key: K,
    cb: (v: Schema[K]) => void,
  ): () => void
  clearStorage: () => Promise<void>
}
