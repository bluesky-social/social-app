/**
 * URL helpers for the logged-out "get the app" QR card.
 *
 * The QR payload is the canonical bsky.app URL of the page being viewed, so a
 * phone with the app installed opens it in-app via universal/app links. A
 * phone without it requests the URL from bskyweb, which sees the `ref` param
 * and redirects to the phone's app store (see `AppQrStoreRedirect` in
 * bskyweb/cmd/bskyweb/server.go). Keep the `ref` value and URL shapes in sync
 * with it.
 *
 * Kept dependency-free so its unit tests stay fast.
 */

const APP_QR_REF = 'web_qr'

export type AppQrContext =
  {type: 'post'; name: string; rkey: string} | {type: 'profile'; name: string}

/**
 * Maps the active route to a QR context, or null when the card should not
 * render for this route.
 */
export function getAppQrContext(
  routeName: string,
  params: object | undefined,
): AppQrContext | null {
  const {name, rkey} = (params ?? {}) as {name?: unknown; rkey?: unknown}
  if (typeof name !== 'string' || !name) return null
  if (routeName === 'PostThread') {
    if (typeof rkey !== 'string' || !rkey) return null
    return {type: 'post', name, rkey}
  }
  if (routeName === 'Profile') {
    return {type: 'profile', name}
  }
  return null
}

/** The URL encoded into the QR code. */
export function getAppQrUrl(context: AppQrContext): string {
  // Handles, DIDs and rkeys are already URL-safe path segments
  const path =
    context.type === 'post'
      ? `/profile/${context.name}/post/${context.rkey}`
      : `/profile/${context.name}`
  return `https://bsky.app${path}?ref=${APP_QR_REF}`
}

/**
 * Returns the QR context type if `url` was opened from the QR card, so the
 * open can be logged. Returns null for any other URL.
 */
export function getAppQrOpenType(url: string): 'post' | 'profile' | null {
  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return null
  }
  if (parsed.searchParams.get('ref') !== APP_QR_REF) return null
  return getPathType(parsed.pathname)
}

/**
 * Returns the QR context type if the app was installed from the QR card, so
 * the install can be logged. Returns null for any other install.
 *
 * `referrer` is the Play Store install referrer, a query string. bskyweb sets
 * it when it sends a phone that scanned the card to the Play Store, with the
 * scanned path in `utm_content`.
 */
export function getAppQrInstallType(
  referrer: string,
): 'post' | 'profile' | null {
  const params = new URLSearchParams(referrer)
  if (params.get('utm_source') !== APP_QR_REF) return null
  return getPathType(params.get('utm_content') ?? '')
}

function getPathType(pathname: string): 'post' | 'profile' {
  return /^\/profile\/[^/]+\/post\/[^/]+\/?$/.test(pathname)
    ? 'post'
    : 'profile'
}
