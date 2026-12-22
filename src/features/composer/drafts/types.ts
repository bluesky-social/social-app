/**
 * Why a draft save failed. Like other composer failures, state and results
 * hold only this code; the UI turns it into copy.
 */
export type DraftSaveErrorCode =
  /** Drafts have no reply target, so a reply can't be saved. */
  | 'reply-not-supported'
  /** The draft schema allows at most 100 posts. */
  | 'too-many-posts'
  /** A post's text is over the draft limit (1000 graphemes). */
  | 'text-too-long'
  /** Copying media into draft storage failed; nothing was saved. */
  | 'media-save-failed'
  /** The account already has the maximum number of drafts. */
  | 'draft-limit-reached'
  /** The server refused the save; nothing was saved. */
  | 'save-rejected'
  /**
   * The save may or may not have reached the server. Saving again is fine; a
   * new draft might be duplicated.
   */
  | 'save-uncertain'

export type DraftSaveError = {
  code: DraftSaveErrorCode
  /** The post the error is about, when it is about one. */
  postId?: string
  postIndex?: number
  /** The original failure, for diagnostics only. */
  cause?: unknown
}

export type DraftSaveResult =
  {ok: true; draftId: string} | {ok: false; error: DraftSaveError}

/**
 * Draft media storage keyed by local ref path: device files on native,
 * IndexedDB on web. Production uses `draftMediaStorage`.
 */
export type DraftMediaStorage = {
  /** Whether a stored copy exists under this path. */
  exists(localRefPath: string): Promise<boolean>
  /** Copies the bytes at `sourceUri` under a new path. */
  save(localRefPath: string, sourceUri: string): Promise<void>
  /** Deletes a stored copy; missing copies are fine. */
  remove(localRefPath: string): Promise<void>
  /**
   * Whether a native file at `uri` can still be read. Only asked about
   * compressed video output, which only native keeps.
   */
  fileExists(uri: string): boolean
}
