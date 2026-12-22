import * as storage from '#/view/com/composer/drafts/state/storage'
import {type DraftMediaStorage} from '#/features/composer/drafts/types'

/** The existing composer's IndexedDB draft media, shared so drafts stay compatible. */
export const draftMediaStorage: DraftMediaStorage = {
  async exists(localRefPath) {
    await storage.ensureMediaCachePopulated()
    return storage.mediaExists(localRefPath)
  },
  save: storage.saveMediaToLocal,
  remove: storage.deleteMediaFromLocal,
  /* Web never keeps compressed output for drafts; see the upload service. */
  fileExists: () => false,
}
