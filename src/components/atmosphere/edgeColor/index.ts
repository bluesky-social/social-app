import {useQuery} from '@tanstack/react-query'

import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {sampleImageEdgeColor, sampleImageTintColor} from './sample'

const useImageEdgeColorQueryKeyRoot = 'useImageEdgeColorQuery'

/**
 * The color along the bottom edge of an image, as hex, so a surface under it
 * can continue it. Undefined until it's read, and when it can't be.
 */
export function useImageEdgeColor(uri: string | undefined) {
  const {data} = useQuery({
    queryKey: createQueryKey(useImageEdgeColorQueryKeyRoot, {uri: uri ?? ''}),
    queryFn: () => sampleImageEdgeColor(uri ?? ''),
    enabled: !!uri,
    // An image's pixels don't change.
    staleTime: STALE.INFINITY,
    retry: false,
  })
  return data ?? undefined
}

const useImageTintColorQueryKeyRoot = 'useImageTintColorQuery'

/**
 * A dark tint in an image's main color, as hex, for a surface that takes its
 * color from e.g. a logo and has white text on it. Undefined until it's read,
 * and when it can't be.
 */
export function useImageTintColor(uri: string | undefined) {
  const {data} = useQuery({
    queryKey: createQueryKey(useImageTintColorQueryKeyRoot, {uri: uri ?? ''}),
    queryFn: () => sampleImageTintColor(uri ?? ''),
    enabled: !!uri,
    // An image's pixels don't change.
    staleTime: STALE.INFINITY,
    retry: false,
  })
  return data ?? undefined
}
