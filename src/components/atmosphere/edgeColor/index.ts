import {useQuery} from '@tanstack/react-query'

import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {darkenForWhiteText} from './blurhash'
import {sampleImageEdgeColor, sampleImageMainColor} from './sample'

const useImageEdgeColorQueryKeyRoot = 'useImageEdgeColorQuery'

/**
 * When to read an image's color. A card passes `enabled: false` until its
 * own copy of the image has loaded: on native the read then comes from the
 * disk cache instead of a second download, and on web a card far down the
 * feed doesn't fetch anything before it's near the screen. A color already
 * read shows either way.
 */
type ColorOptions = {enabled?: boolean}

/**
 * The color along the bottom edge of an image, as hex, so a surface under it
 * can continue it. Undefined until it's read, and when it can't be.
 */
export function useImageEdgeColor(
  uri: string | undefined,
  {enabled = true}: ColorOptions = {},
) {
  const {data} = useQuery({
    queryKey: createQueryKey(useImageEdgeColorQueryKeyRoot, {uri: uri ?? ''}),
    queryFn: () => sampleImageEdgeColor(uri ?? ''),
    enabled: !!uri && enabled,
    // An image's pixels don't change.
    staleTime: STALE.INFINITY,
    retry: false,
  })
  return data ?? undefined
}

const useImageMainColorQueryKeyRoot = 'useImageMainColorQuery'

/**
 * The color that covers the most of an image, e.g. a logo, as hex. Undefined
 * until it's read, and when it can't be.
 */
export function useImageMainColor(
  uri: string | undefined,
  {enabled = true}: ColorOptions = {},
) {
  const {data} = useQuery({
    queryKey: createQueryKey(useImageMainColorQueryKeyRoot, {uri: uri ?? ''}),
    queryFn: () => sampleImageMainColor(uri ?? ''),
    enabled: !!uri && enabled,
    // An image's pixels don't change.
    staleTime: STALE.INFINITY,
    retry: false,
  })
  return data ?? undefined
}

/**
 * A dark tint in an image's main color, as hex, for a surface that takes its
 * color from e.g. a logo and has white text on it. Undefined until it's read,
 * and when it can't be.
 */
export function useImageTintColor(uri: string | undefined) {
  const main = useImageMainColor(uri)
  return main && darkenForWhiteText(main)
}
