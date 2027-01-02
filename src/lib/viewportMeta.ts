type Directives = Record<string, string>

const overrides = new Set<Directives>()
let baseContent: string | undefined

/**
 * Overrides directives in the viewport meta tag until the returned function is
 * called. Overrides stack, so independent callers can't clobber each other's
 * changes or restore a stale copy of the tag. Web only.
 */
export function overrideViewportMeta(directives: Directives): () => void {
  const entry = {...directives}
  overrides.add(entry)
  apply()
  return () => {
    if (overrides.delete(entry)) apply()
  }
}

function apply() {
  const meta = document.querySelector('meta[name="viewport"]')
  if (!(meta instanceof HTMLMetaElement)) return

  if (overrides.size === 0) {
    if (baseContent !== undefined) meta.content = baseContent
    baseContent = undefined
    return
  }

  baseContent ??= meta.content

  const merged = parse(baseContent)
  for (const directives of overrides) {
    for (const [key, value] of Object.entries(directives)) {
      merged.set(key, value)
    }
  }
  const content = Array.from(merged, ([key, value]) => `${key}=${value}`).join(
    ', ',
  )
  if (meta.content !== content) {
    meta.content = content
  }
}

function parse(content: string) {
  const directives = new Map<string, string>()
  for (const part of content.split(',')) {
    const [key, value] = part.split('=').map(s => s.trim())
    if (key) directives.set(key, value ?? '')
  }
  return directives
}
