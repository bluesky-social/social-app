import {useQuery} from '@tanstack/react-query'

import {isBlueskyHostedUrl} from '#/lib/strings/url-helpers'
import {STALE} from '#/state/queries'
import {resolvePdsForIdentifier, RQKEY} from '#/state/queries/pds-detection'
import {type SessionAccount} from '#/state/session'

export type MovedAccount = {pdsUrl: string; handle: string | null}

/**
 * Whether the PDS in an account's DID document is a different host from the one
 * its session signs in with.
 *
 * Compares against the login service, not the stored `pdsUrl`: a refresh can
 * update `pdsUrl` to the new PDS while the tokens still come from the old one.
 * Bluesky's PDSes all share the bsky.social login, so moves between them don't
 * count.
 */
export function hasMovedHost(service: string, pdsUrl: string): boolean {
  if (isBlueskyHostedUrl(service) && isBlueskyHostedUrl(pdsUrl)) return false
  try {
    return new URL(service).origin !== new URL(pdsUrl).origin
  } catch {
    return false
  }
}

/**
 * Where the account lives now, if it has migrated away from the server this
 * session signs in with. `data` is null if it hasn't.
 */
export function useMovedAccountQuery(account: SessionAccount | undefined) {
  const did = account?.did ?? ''
  const service = account?.service ?? ''
  return useQuery({
    enabled: !!account,
    queryKey: RQKEY(did),
    queryFn: () => resolvePdsForIdentifier(did),
    staleTime: STALE.MINUTES.FIVE,
    select: (identity): MovedAccount | null =>
      identity?.pdsUrl && hasMovedHost(service, identity.pdsUrl)
        ? {pdsUrl: identity.pdsUrl, handle: identity.handle}
        : null,
  })
}
