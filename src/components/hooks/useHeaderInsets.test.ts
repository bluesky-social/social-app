import {useReservedRegions} from 'react-native-reserved-regions'
import {
  useSafeAreaFrame,
  useSafeAreaInsets,
} from 'react-native-safe-area-context'
import {renderHook} from '@testing-library/react-native'

import {useHeaderInsets} from '#/components/hooks/useHeaderInsets.ios'
import {useHeaderOffset} from '#/components/hooks/useHeaderOffset'

jest.mock('react-native-reserved-regions', () => ({
  useReservedRegions: jest.fn(),
}))
jest.mock('#/alf', () => ({useBreakpoints: () => ({gtMobile: false})}))

const frame = {x: 525, y: 0, width: 144, height: 82}

beforeEach(() => {
  jest
    .mocked(useSafeAreaFrame)
    .mockReturnValue({x: 0, y: 0, width: 669, height: 951})
  jest
    .mocked(useSafeAreaInsets)
    .mockReturnValue({top: 82, bottom: 34, left: 0, right: 0})
})

it('reserves through the right edge only while the corner is occupied', () => {
  const regions = jest.mocked(useReservedRegions)
  regions.mockReturnValue([])
  const {result, rerender} = renderHook(useHeaderInsets)
  expect(result.current).toEqual({top: 82, right: 0})

  regions.mockReturnValue([
    {kind: 'occlusion', frame: {...frame, x: 615, width: 30}},
    {kind: 'occlusion', frame},
  ])
  rerender({})
  expect(result.current).toEqual({top: 0, right: 144})

  regions.mockReturnValue([])
  rerender({})
  expect(result.current).toEqual({top: 82, right: 0})
})

it('moves the first post up by the height of the row that was saved', () => {
  const regions = jest.mocked(useReservedRegions)
  regions.mockReturnValue([])
  const {result, rerender} = renderHook(useHeaderOffset)
  const original = result.current
  regions.mockReturnValue([{kind: 'occlusion', frame}])
  rerender({})
  expect(original - result.current).toBe(48)
})

it('keeps the top inset for a hinge, centered cutout or lower occlusion', () => {
  jest.mocked(useReservedRegions).mockReturnValue([
    {kind: 'division', frame, occludesContent: false},
    {kind: 'occlusion', frame: {...frame, x: 300}},
    {kind: 'occlusion', frame: {...frame, y: 82}},
  ])
  expect(renderHook(useHeaderInsets).result.current).toEqual({
    top: 82,
    right: 0,
  })
})

it('does not move into a row that also has a centered obstruction', () => {
  jest.mocked(useReservedRegions).mockReturnValue([
    {kind: 'occlusion', frame},
    {kind: 'occlusion', frame: {...frame, x: 300}},
  ])
  expect(renderHook(useHeaderInsets).result.current.top).toBe(82)
})
