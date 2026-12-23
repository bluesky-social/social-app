import {LABELS} from '@bsky/sdk/moderation'

/**
 * `LABELS` is used as a lookup table keyed by label value, both by the app and
 * by the SDK's moderation code. Without a prototype, a lookup can only find the
 * definitions the table lists.
 *
 * Imported for its side effect by the app's entry points, before anything is
 * moderated.
 *
 * TODO: remove once the app is on an `@bsky/sdk` release that looks label
 * definitions up this way itself.
 */
Object.setPrototypeOf(LABELS, null)
