import {useIsMutating, useMutation} from '@tanstack/react-query'

import {wait} from '#/lib/async/wait'
import {useHaptics} from '#/lib/haptics'
import {IS_WEB} from '#/env'

/**
 * How long the spinner stays for. After a pull, the bounce keeps it there for a
 * moment even if the refresh is instant, but here it would close while it's
 * still opening. That takes 300ms, so this leaves it open for half a second.
 */
const MIN_DURATION = 800
/**
 * It only opens once the list has finished scrolling to the top.
 */
const SCROLL_TO_TOP_DURATION = 300

const MUTATION_KEY = ['refresh-indicator']

/**
 * For refreshes that don't start with a pull, such as pressing the current tab.
 * Call `showRefresh` with the refresh as the list starts scrolling to the top,
 * and pass `isRefreshing` to the list, so that its refresh control opens.
 *
 * Does nothing on web, which has no refresh control.
 */
export function useRefreshIndicator() {
  const haptics = useHaptics()
  // A mutation so that useIsRefreshIndicatorShown can find it
  const {mutate, isPending} = useMutation({
    mutationKey: MUTATION_KEY,
    networkMode: 'always',
    mutationFn: async ({
      refresh,
      minDuration,
    }: {
      refresh: Promise<unknown> | undefined
      minDuration: number
    }) => {
      await wait(minDuration, refresh)
    },
  })

  const showRefresh = (
    refresh: Promise<unknown> | undefined,
    {isScrolledDown}: {isScrolledDown: boolean},
  ) => {
    if (IS_WEB) return
    haptics.tap()
    mutate({
      refresh,
      minDuration: MIN_DURATION + (isScrolledDown ? SCROLL_TO_TOP_DURATION : 0),
    })
  }

  return {isRefreshing: isPending, showRefresh}
}

/**
 * Whether any list is showing a refresh that didn't start with a pull.
 */
export function useIsRefreshIndicatorShown() {
  return useIsMutating({mutationKey: MUTATION_KEY}) > 0
}
