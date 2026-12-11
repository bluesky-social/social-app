import {View} from 'react-native'
import {render, screen} from '@testing-library/react-native'

import {ActivityFeedSkeleton} from '../ActivityFeedSkeleton'

jest.mock('#/components/Layout', () => {
  const {View: MockView} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Center: ({
      children,
      testID,
    }: {
      children: React.ReactNode
      testID?: string
    }) => (
      <MockView testID={testID} nativeID="center">
        {children}
      </MockView>
    ),
  }
})
jest.mock('#/screens/Atmosphere/activity/components/ActivityRow', () => ({
  EDGE_HEADER_STYLE: [{paddingHorizontal: 12, paddingVertical: 12}],
}))
jest.mock('#/components/atmosphere/StandardSite/DocumentCover', () => ({
  IMAGE_ASPECT_RATIO: 16 / 9,
}))

/** Every view's flattened style, for finding the card frames. */
function styles() {
  return screen.UNSAFE_getAllByType(View).map(view => {
    const style = view.props.style as unknown
    return Object.assign(
      {},
      ...((Array.isArray(style) ? style.flat(Infinity) : [style]).filter(
        Boolean,
      ) as object[]),
    ) as Record<string, unknown>
  })
}

it('sits in the feed’s center column', () => {
  render(<ActivityFeedSkeleton />)
  expect(screen.getByTestId('activityFeedLoading')).toHaveProp(
    'nativeID',
    'center',
  )
})

it('draws rounded, bordered cards inset, and square ones edge to edge', () => {
  const {rerender} = render(<ActivityFeedSkeleton />)
  const rounded = styles().filter(s => s.borderRadius && s.borderWidth)
  expect(rounded.length).toBeGreaterThan(0)

  rerender(<ActivityFeedSkeleton edgeToEdge />)
  expect(styles().filter(s => s.borderRadius && s.borderWidth)).toEqual([])
  // Headers take the edge layout's padding over a full-width card.
  expect(styles().some(s => s.paddingHorizontal === 12)).toBe(true)
})
