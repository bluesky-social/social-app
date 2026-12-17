import type * as ReactNativeModule from 'react-native'
import {type StyleProp, StyleSheet, type ViewStyle} from 'react-native'
import {setupI18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render} from '@testing-library/react-native'

import {useResolveGifQuery} from '#/state/queries/resolve-link'
import {ExternalEmbedGif} from '#/view/com/composer/ExternalEmbed'
import * as env from '#/env'
import {type Gif} from '#/features/gifPicker/types'

const mockUseResolveGifQuery = jest.mocked(useResolveGifQuery)
const mockGifControls = jest.fn((_p: {altText?: string}) => null)

// Keep IS_WEB false while embed-player.ts loads (reads window.location at import).
jest.mock('#/env', () => {
  let isWeb = false
  return {
    __esModule: true,
    get IS_WEB() {
      return isWeb
    },
    get IS_NATIVE() {
      return !isWeb
    },
    IS_IOS: false,
    IS_ANDROID: false,
    IS_HIGH_DPI: false,
    __setWeb: (web: boolean) => {
      isWeb = web
    },
  }
})
jest.mock('@lingui/core/macro', () => ({
  msg: (s: TemplateStringsArray, ...v: Array<string | number>) =>
    s.reduce((a, str, i) => a + str + String(v[i] ?? ''), ''),
}))
jest.mock('#/state/queries/resolve-link', () => ({
  useResolveGifQuery: jest.fn(),
  useResolveLinkQuery: jest.fn(() => ({data: undefined, error: null})),
}))
jest.mock('#/state/preferences', () => ({
  useAutoplayDisabled: () => false,
  useExternalEmbedsPrefs: () => ({}),
}))
jest.mock('#/state/preferences/large-alt-badge', () => ({
  useLargeAltBadgeEnabled: () => false,
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({features: {enabled: () => false}}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: (_t, p) => ({[`__atom_${String(p)}`]: true})}),
  tokens: {borderRadius: {md: 8}},
  useTheme: () => ({
    name: 'light',
    palette: new Proxy({}, {get: () => '#000'}),
    atoms: new Proxy({}, {get: () => ({})}),
  }),
  web: (v: unknown) => v,
}))
jest.mock('@bsky.app/alf', () => ({utils: {alpha: () => '#000'}}))
jest.mock('react-native-reanimated', () => {
  const {View: RNView} = require('react-native') as typeof ReactNativeModule
  return {
    __esModule: true,
    default: {View: RNView},
    useAnimatedRef: () => ({current: null}),
  }
})
jest.mock('expo-image', () => ({Image: () => null}))
jest.mock('@bsky.app/expo-bluesky-gif-view', () => {
  const {View: RNView} = require('react-native') as typeof ReactNativeModule
  return {GifView: () => <RNView testID="mockGifView" />}
})
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/Post/Embed/VideoEmbed/GifPresentationControls', () => ({
  GifPresentationControls: (p: {altText?: string}) => {
    const {View: RNView} = require('react-native') as typeof ReactNativeModule
    mockGifControls(p)
    return <RNView testID="mockGifControls" />
  },
}))
jest.mock('#/components/Post/Embed/ExternalEmbed', () => ({
  ExternalEmbed: () => {
    const {View: RNView} = require('react-native') as typeof ReactNativeModule
    return <RNView testID="mockFallbackExternalEmbed" />
  },
}))
jest.mock('#/components/Loader', () => ({
  Loader: () => {
    const {View: RNView} = require('react-native') as typeof ReactNativeModule
    return <RNView testID="mockLoader" />
  },
}))
jest.mock('#/components/Button', () => ({
  Button: (p: {
    onPress: () => void
    label: string
    children?: React.ReactNode
  }) => {
    const {Pressable} = require('react-native') as typeof ReactNativeModule
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={p.label}
        accessibilityHint=""
        onPress={p.onPress}>
        {p.children}
      </Pressable>
    )
  },
  ButtonIcon: () => null,
}))
jest.mock('#/components/icons/Times', () => ({
  TimesLarge_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/ArrowsDiagonal', () => ({
  ArrowsDiagonalOut_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/Typography', () => ({
  Text: ({children}: {children?: React.ReactNode}) => {
    const {Text: RNText} = require('react-native') as typeof ReactNativeModule
    return <RNText>{children}</RNText>
  },
}))
jest.mock('#/components/Post/Embed/AtCard', () => ({AtCard: () => null}))
jest.mock('#/components/Post/Embed/AtCard/providers', () => ({
  getAtCardProvider: () => null,
}))
jest.mock('#/components/Post/Embed/AtmosphereEmbed', () => ({
  AtmosphereEmbed: () => null,
  getAtmosphereEmbedContent: () => null,
}))
jest.mock('#/components/Post/Embed/FeedEmbed', () => ({
  ModeratedFeedEmbed: () => null,
}))
jest.mock('#/components/Post/Embed/JoinRequestEmbed', () => ({
  JoinRequestEmbed: () => null,
}))
jest.mock('#/components/Post/Embed/ListEmbed', () => ({
  ModeratedListEmbed: () => null,
}))
jest.mock('#/components/Post/Embed/StandardSiteEmbed', () => ({
  StandardSiteEmbed: () => null,
}))
jest.mock('#/components/Post/Embed/StandardSiteEmbed/utils', () => ({
  isStandardSiteEmbed: () => false,
}))
jest.mock('#/components/StarterPack/StarterPackCard', () => ({
  Embed: () => null,
}))

const i18n = setupI18n({locale: 'en', messages: {en: {}}})

const makeGif = (width: number, height: number): Gif =>
  ({
    url: 'https://klipy.com/gifs/sample',
    media_formats: {
      gif: {
        url: 'https://static.klipy.com/ii/abc/sample.gif',
        dims: [width, height],
      },
    },
  }) as unknown as Gif

type JsonNode = {
  type: string
  props?: Record<string, unknown>
  children?: Array<JsonNode | string> | null
}

function findNode(
  node: JsonNode | string | null,
  predicate: (n: JsonNode) => boolean,
): JsonNode | null {
  if (!node || typeof node === 'string') return null
  if (predicate(node)) return node
  for (const child of node.children ?? []) {
    const found = findNode(child, predicate)
    if (found) return found
  }
  return null
}

const flatStyle = (n: JsonNode | null) =>
  StyleSheet.flatten(n?.props?.style as StyleProp<ViewStyle>) as
    {aspectRatio?: number} | undefined

function expectRatioBox(root: JsonNode | null, expected: number): JsonNode {
  const box = findNode(root, n => typeof flatStyle(n)?.aspectRatio === 'number')
  expect(box).not.toBeNull()
  expect(flatStyle(box)?.aspectRatio).toBeCloseTo(expected)
  return box!
}

const hasRemoveButton = (node: JsonNode | null) =>
  Boolean(
    findNode(node, n => n.props?.accessibilityLabel === 'Remove attachment'),
  )

function mockResolved(uri: string, description = 'Alt: Sample GIF') {
  mockUseResolveGifQuery.mockReturnValue({
    data: {type: 'external', uri, title: 'Sample GIF', description},
    error: null,
  } as never)
}

function renderExternalGif(gif: Gif, onRemove = jest.fn()) {
  const screen = render(
    <I18nProvider i18n={i18n}>
      <ExternalEmbedGif gif={gif} onRemove={onRemove} />
    </I18nProvider>,
  )
  return {screen, onRemove}
}

beforeEach(() => {
  jest.clearAllMocks()
  ;(env as unknown as {__setWeb: (web: boolean) => void}).__setWeb(true)
})

describe('ExternalEmbedGif', () => {
  it('anchors the remove button inside the constrained frame for a tall Klipy GIF', () => {
    mockResolved(
      'https://static.klipy.com/ii/abc/tall.gif?ww=200&hh=400&mp4=tallMp4&webm=tallWebm',
    )
    const {screen, onRemove} = renderExternalGif(makeGif(200, 400))
    const box = expectRatioBox(screen.toJSON() as JsonNode, 0.5)
    expect(findNode(box, n => n.props?.testID === 'mockGifView')).not.toBeNull()
    expect(hasRemoveButton(box)).toBe(true)

    fireEvent.press(screen.getByLabelText('Remove attachment'))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('clamps very tall Tenor GIFs to 1:2 and keeps remove button inside GifEmbed', () => {
    mockResolved(
      'https://media.tenor.com/12345AAAAC6789/verytall.gif?ww=100&hh=500',
      'ALT: Very tall',
    )
    const {screen} = renderExternalGif(makeGif(100, 500))
    const box = expectRatioBox(screen.toJSON() as JsonNode, 0.5)
    expect(hasRemoveButton(box)).toBe(true)
  })

  it('preserves landscape GIF aspect ratio and hides ALT badge in composer', () => {
    mockResolved(
      'https://static.klipy.com/ii/abc/wide.gif?ww=480&hh=270&mp4=wideMp4&webm=wideWebm',
    )
    const {screen, onRemove} = renderExternalGif(makeGif(480, 270))
    expectRatioBox(screen.toJSON() as JsonNode, 480 / 270)
    expect(mockGifControls).toHaveBeenCalledWith(
      expect.objectContaining({altText: undefined}),
    )

    fireEvent.press(screen.getByLabelText('Remove attachment'))
    expect(onRemove).toHaveBeenCalledTimes(1)
  })

  it('constrains the loading container, clamps tall dims, and defaults missing dims to 16:9', () => {
    mockUseResolveGifQuery.mockReturnValue({
      data: undefined,
      error: null,
    } as never)
    const {screen, onRemove} = renderExternalGif(makeGif(100, 500))
    const box = expectRatioBox(screen.toJSON() as JsonNode, 0.5)
    expect(findNode(box, n => n.props?.testID === 'mockLoader')).not.toBeNull()
    expect(hasRemoveButton(box)).toBe(true)
    fireEvent.press(screen.getByLabelText('Remove attachment'))
    expect(onRemove).toHaveBeenCalledTimes(1)

    const {screen: fallbackScreen} = renderExternalGif(makeGif(0, 0))
    expectRatioBox(fallbackScreen.toJSON() as JsonNode, 16 / 9)
  })

  it('renders remove button on error and non-GIF external fallback', () => {
    mockUseResolveGifQuery.mockReturnValue({
      data: undefined,
      error: new Error('Resolve failed'),
    } as never)
    const {screen: errScreen, onRemove: onRemoveErr} = renderExternalGif(
      makeGif(200, 400),
    )
    expect(errScreen.getByText('Resolve failed')).toBeTruthy()
    fireEvent.press(errScreen.getByLabelText('Remove attachment'))
    expect(onRemoveErr).toHaveBeenCalledTimes(1)

    mockResolved('https://example.com/other', '')
    const {screen: fbScreen, onRemove: onRemoveFb} = renderExternalGif(
      makeGif(200, 400),
    )
    expect(fbScreen.getByTestId('mockFallbackExternalEmbed')).toBeTruthy()
    fireEvent.press(fbScreen.getByLabelText('Remove attachment'))
    expect(onRemoveFb).toHaveBeenCalledTimes(1)
  })
})
