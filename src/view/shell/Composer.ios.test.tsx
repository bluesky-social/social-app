import {isValidElement} from 'react'
import {Modal} from 'react-native'
import {SafeAreaProvider} from 'react-native-safe-area-context'
import {fireEvent, render} from '@testing-library/react-native'

import {ComposePost} from '#/view/com/composer/Composer'
import * as env from '#/env'
import {EditPostComposer} from '#/features/editPost/EditPostComposer'
import {Composer} from './Composer.ios'

const mockCancel = jest.fn()
let mockComposerState: object | undefined = {}

jest.mock('#/env', () => ({
  __esModule: true,
  IS_IPAD: true,
  IS_LIQUID_GLASS: true,
}))
jest.mock('#/state/shell/composer', () => ({
  useComposerState: () => mockComposerState,
}))
jest.mock('#/view/com/composer/Composer', () => ({
  ComposePost: () => null,
  useComposerCancelRef: () => ({current: {onPressCancel: mockCancel}}),
}))
jest.mock('#/storage/hooks/compat-composer', () => ({
  useCompatComposerEnabled: () => [false, () => {}],
}))
jest.mock('#/features/editPost/EditPostComposer', () => ({
  EditPostComposer: () => null,
}))
jest.mock('#/alf', () => {
  const {createContext} = jest.requireActual<typeof import('react')>('react')
  return {
    atoms: {flex_1: {flex: 1}},
    BreakpointWidthContext: createContext<number | undefined>(undefined),
    useTheme: () => ({atoms: {bg: {backgroundColor: 'white'}}}),
  }
})
jest.mock('#/components/Tooltip', () => ({
  SheetCompatProvider: ({children}: React.PropsWithChildren) => children,
}))

afterEach(() => {
  jest.restoreAllMocks()
  jest.clearAllMocks()
  mockComposerState = {}
})

it('presents the iPad composer as a form sheet with its own safe area', () => {
  const result = render(<Composer />)
  const modal = result.UNSAFE_getByType(Modal)

  expect(modal.props.presentationStyle).toBe('formSheet')
  expect(modal.props.supportedOrientations).toEqual([
    'portrait',
    'portrait-upside-down',
    'landscape-left',
    'landscape-right',
  ])
  expect(result.UNSAFE_getByType(SafeAreaProvider)).toBeTruthy()
})

it('preserves the portrait page sheet on iPhone', () => {
  jest.replaceProperty(env, 'IS_IPAD', false)
  const result = render(<Composer />)
  const modal = result.UNSAFE_getByType(Modal)

  expect(modal.props.presentationStyle).toBe('pageSheet')
  expect(modal.props.supportedOrientations).toEqual(['portrait'])
  expect(result.UNSAFE_queryByType(SafeAreaProvider)).toBeNull()
})

it('keeps native dismissal routed through composer cancellation', () => {
  const result = render(<Composer />)
  fireEvent(result.UNSAFE_getByType(Modal), 'requestClose')

  expect(mockCancel).toHaveBeenCalledTimes(1)
})

// The Modal mock renders nothing once hidden, so check what it was given
function modalRenders(
  result: ReturnType<typeof render>,
  type: React.ElementType,
): boolean {
  function contains(node: React.ReactNode): boolean {
    if (Array.isArray(node)) return node.some(contains)
    if (!isValidElement<{children?: React.ReactNode}>(node)) return false
    return node.type === type || contains(node.props.children)
  }
  return contains(result.UNSAFE_getByType(Modal).props.children)
}

it('keeps the edit composer mounted while the sheet closes', () => {
  mockComposerState = {
    editPost: {uri: 'at://did:plc:alice/app.bsky.feed.post/1'},
  }
  const result = render(<Composer />)
  expect(modalRenders(result, EditPostComposer)).toBe(true)

  mockComposerState = undefined
  result.rerender(<Composer />)
  expect(result.UNSAFE_getByType(Modal).props.visible).toBe(false)
  expect(modalRenders(result, EditPostComposer)).toBe(true)
  expect(modalRenders(result, ComposePost)).toBe(false)

  mockComposerState = {}
  result.rerender(<Composer />)
  expect(modalRenders(result, ComposePost)).toBe(true)
})
