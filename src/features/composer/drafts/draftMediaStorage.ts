import {File} from 'expo-file-system'

import * as storage from '#/view/com/composer/drafts/state/storage'
import {type DraftMediaStorage} from '#/features/composer/drafts/types'

/** The existing composer's draft media files, shared so drafts stay compatible. */
export const draftMediaStorage: DraftMediaStorage = {
  async exists(localRefPath) {
    await storage.ensureMediaCachePopulated()
    return storage.mediaExists(localRefPath)
  },
  save: storage.saveMediaToLocal,
  remove: storage.deleteMediaFromLocal,
  fileExists(uri) {
    try {
      return new File(uri).exists
    } catch {
      return false
    }
  },
}
