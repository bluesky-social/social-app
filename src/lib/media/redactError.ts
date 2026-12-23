const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi
/*
 * Keeps the provider name only, dropping any `<userId>@` prefix. Android
 * doesn't encode apostrophes in URIs, so only whitespace or `"` ends it.
 */
const CONTENT_URI_RE = /content:\/\/(?:\d+@)?([a-z0-9_.-]+)[^\s"]*/gi
/*
 * The closing quote must match the opening one and be followed by a delimiter,
 * so apostrophes inside file names (`'/a/Alice's photo.jpg'`) don't end it.
 */
const QUOTED_PATH_RE =
  /(['"])((?:file:(?:\/\/)?)?\/[^\r\n]*?)\1(?=$|[\s,.;:!?)\]}>])/g
// Trailing punctuation is left out, e.g. `/a/b.mp4: open failed: ENOENT`
const UNQUOTED_PATH_RE =
  /(^|[\s(=])((?:file:(?:\/\/)?)?\/[^\s'"()]*[^\s'"():,;.])/g
/*
 * Android internal and app-specific external storage, and the iOS app and app
 * group containers (container ID already replaced with `<uuid>`).
 */
const APP_SANDBOX_RE =
  /^(?:file:(?:\/\/)?)?(?:\/data\/(?:data|user(?:_de)?\/\d+)\/xyz\.blueskyweb\.app|\/storage\/emulated\/\d+\/Android\/(?:data|media)\/xyz\.blueskyweb\.app|(?:\/private)?\/var\/mobile\/Containers\/(?:Data\/Application|Shared\/AppGroup)\/<uuid>)(?:\/|$)/
const EXTENSION_RE = /\.[a-z0-9]{1,5}$/i

/**
 * Paths inside the app sandbox are useful for diagnosis (which cache dir,
 * which stage), so we keep the directories and only redact file names that
 * might come from the user. Paths outside the sandbox (e.g. shared storage)
 * can contain user-chosen folder and file names, so we keep just the extension.
 */
function redactPath(path: string) {
  const ext = path.match(EXTENSION_RE)?.[0] ?? ''
  if (!APP_SANDBOX_RE.test(path)) {
    return `${path.startsWith('file:') ? 'file://' : ''}<external>${ext}`
  }
  const slash = path.lastIndexOf('/')
  const name = path.slice(slash + 1)
  /*
   * No extension usually means a directory, e.g. `cache/ImagePicker`. Files
   * the picker writes are named with a UUID only.
   */
  if (!ext || name === `<uuid>${ext}`) return path
  return `${path.slice(0, slash + 1)}<file>${ext}`
}

/**
 * Best-effort removal of identifiers and user file names from native media
 * error messages (picker, compressor). UUIDs cover iOS app container IDs,
 * photo library asset IDs, and blob URLs. Paths that aren't quoted and contain
 * spaces can still partially leak.
 */
export function redactErrorMessage(message: string) {
  return message
    .replace(UUID_RE, '<uuid>')
    .replace(CONTENT_URI_RE, 'content://$1/<redacted>')
    .replace(
      QUOTED_PATH_RE,
      (_, quote, path) => quote + redactPath(path) + quote,
    )
    .replace(UNQUOTED_PATH_RE, (_, prefix, path) => prefix + redactPath(path))
}

/**
 * Redacts the error's message in place so Sentry still sees the original
 * error type and stack frames. Only the message header of the stack is
 * rewritten; frames are left alone so symbolication isn't affected.
 */
export function redactError(e: unknown): Error | string {
  if (!(e instanceof Error)) return redactErrorMessage(String(e))
  const original = e.message
  const redacted = redactErrorMessage(original)
  if (redacted === original) return e
  try {
    e.message = redacted
    if (e.stack) e.stack = e.stack.replace(original, () => redacted)
    return e
  } catch {
    return redacted
  }
}
