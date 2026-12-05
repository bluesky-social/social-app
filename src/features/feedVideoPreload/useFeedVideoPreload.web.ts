import {type ViewabilityConfigCallbackPair} from './queue'

/**
 * Web plays feed videos with its own JS-driven activation (see
 * `ActiveVideoWebContext`) and has no native preloading, so feeds get no
 * scope here.
 */
export function useFeedVideoPreload<Row>(_: {
  rows: readonly Row[]
  getVideos: (row: Row) => readonly string[]
  isFocused: boolean
  activationInsetTop: number
}): {
  scope: string | undefined
  viewabilityPairs: ViewabilityConfigCallbackPair[] | undefined
} {
  return {scope: undefined, viewabilityPairs: undefined}
}
