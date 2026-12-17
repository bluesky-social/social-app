import {getPdsEndpoint} from '@atproto/common-web'
import {AtUri} from '@atproto/syntax'
import {type QueryClient, useQuery, useQueryClient} from '@tanstack/react-query'

import {resolveDidDoc} from '#/lib/api/resolveDidDoc'
import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {isStandardSitePublicationUri} from '#/components/atmosphere/StandardSite/utils'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication

/** One of a publication's newest articles, read from its author's repo. */
export type LatestDocument = {
  uri: string
  title: string
  publishedAt: string
  /** The article on the publication's site, when the record gives its path. */
  url?: string
}

/** How many articles a card lists. */
export const LATEST_DOCUMENT_COUNT = 3

/*
 * Records come back whole, article text included, so a page of six can be
 * 150 KB. Most authors write one publication, so the first small page
 * usually has three; a second, larger one covers authors who write several.
 */
const PAGE_SIZES = [6, 12]

const usePdsEndpointQueryKeyRoot = 'usePdsEndpointQuery'

/** An account's PDS, from its DID document. Shared by every card of theirs. */
function pdsEndpointQueryOptions(did: string) {
  return {
    queryKey: createQueryKey(usePdsEndpointQueryKeyRoot, {did}),
    queryFn: async ({signal}: {signal: AbortSignal}) => {
      const doc = await resolveDidDoc(did, signal)
      const endpoint = doc && getPdsEndpoint(doc)
      if (!endpoint) throw new Error('No PDS in DID document')
      return endpoint
    },
    // Accounts rarely move PDS.
    staleTime: STALE.HOURS.ONE,
    retry: 1,
  }
}

const useLatestPublicationDocumentsQueryKeyRoot =
  'useLatestPublicationDocumentsQuery'

/** The publication's record URI, which its articles point to. */
function getPublicationRecordUri(view: PublicationView) {
  return view.associatedRefs?.find(isStandardSitePublicationUri)?.uri
}

function latestDocumentsQueryOptions(
  queryClient: QueryClient,
  view: PublicationView,
) {
  const publicationUri = getPublicationRecordUri(view)
  return {
    queryKey: createQueryKey(useLatestPublicationDocumentsQueryKeyRoot, {
      uri: publicationUri ?? '',
    }),
    queryFn: ({signal}: {signal: AbortSignal}) =>
      fetchLatestDocuments({
        queryClient,
        publicationUri: publicationUri ?? '',
        siteUrl: view.uri,
        signal,
      }),
    enabled: !!publicationUri,
    staleTime: STALE.MINUTES.FIVE,
    retry: 1,
  }
}

/**
 * A publication's newest articles, read straight from its author's PDS,
 * since the appview doesn't send them. Empty while loading and when they
 * can't be read.
 */
export function useLatestPublicationDocuments(
  view: PublicationView,
  enabled = true,
) {
  const queryClient = useQueryClient()
  const options = latestDocumentsQueryOptions(queryClient, view)
  const {data} = useQuery({...options, enabled: enabled && options.enabled})
  return data ?? []
}

/**
 * Starts loading the newest articles of these publications, so their cards
 * render with the list. Never throws: a card whose list failed loads its own.
 */
export function prefetchLatestPublicationDocuments(
  queryClient: QueryClient,
  views: Iterable<PublicationView>,
) {
  const seen = new Set<string>()
  const requests: Promise<void>[] = []
  for (const view of views) {
    const options = latestDocumentsQueryOptions(queryClient, view)
    const uri = getPublicationRecordUri(view)
    if (!uri || seen.has(uri)) continue
    seen.add(uri)
    // A card that shows retries its own; the prefetch doesn't wait on one.
    requests.push(queryClient.prefetchQuery({...options, retry: false}))
  }
  return Promise.all(requests).then(() => undefined)
}

/**
 * Lists the author's article records newest first, a page at a time, and
 * keeps the ones in this publication until there are enough.
 */
export async function fetchLatestDocuments({
  queryClient,
  publicationUri,
  siteUrl,
  signal,
}: {
  queryClient: QueryClient
  publicationUri: string
  siteUrl: string
  signal?: AbortSignal
}): Promise<LatestDocument[]> {
  const did = new AtUri(publicationUri).host
  const pds = await queryClient.fetchQuery(pdsEndpointQueryOptions(did))
  const base = siteUrl.replace(/\/+$/, '')
  // An article points at its publication by record URI or by site URL.
  const sites = new Set([publicationUri, base])
  const found: LatestDocument[] = []
  let cursor: string | undefined
  for (const limit of PAGE_SIZES) {
    const params = new URLSearchParams({
      repo: did,
      collection: site.standard.document.$type,
      limit: String(limit),
    })
    if (cursor) params.set('cursor', cursor)
    const res = await fetch(
      `${pds.replace(/\/+$/, '')}/xrpc/com.atproto.repo.listRecords?${params}`,
      {signal},
    )
    if (!res.ok) throw new Error(`listRecords failed: ${res.status}`)
    const body = (await res.json()) as {
      records?: {uri: string; value: unknown}[]
      cursor?: string
    }
    for (const record of body.records ?? []) {
      const doc = toLatestDocument(record, sites, base)
      if (doc) found.push(doc)
    }
    cursor = body.cursor
    if (found.length >= LATEST_DOCUMENT_COUNT || !cursor) break
  }
  return found
    .sort((x, y) => y.publishedAt.localeCompare(x.publishedAt))
    .slice(0, LATEST_DOCUMENT_COUNT)
}

/** The parts of a record a card shows, or undefined if it isn't one of ours. */
function toLatestDocument(
  record: {uri: string; value: unknown},
  sites: Set<string>,
  base: string,
): LatestDocument | undefined {
  const value = record.value as Record<string, unknown> | null
  if (!value || typeof value !== 'object') return undefined
  const {site: siteRef, title, publishedAt, path} = value
  if (typeof siteRef !== 'string' || !sites.has(siteRef.replace(/\/+$/, ''))) {
    return undefined
  }
  if (typeof title !== 'string' || !title.trim()) return undefined
  if (typeof publishedAt !== 'string' || isNaN(Date.parse(publishedAt))) {
    return undefined
  }
  return {
    uri: record.uri,
    title: title.trim(),
    publishedAt,
    url:
      typeof path === 'string' && base.startsWith('https://')
        ? `${base}${path.startsWith('/') ? '' : '/'}${path}`
        : undefined,
  }
}
