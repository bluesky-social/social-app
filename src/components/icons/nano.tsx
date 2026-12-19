import {forwardRef, useSyncExternalStore} from 'react'
import {
  type ColorValue,
  type StyleProp,
  StyleSheet,
  type ViewStyle,
} from 'react-native'
import {
  addFontIntegrityListener,
  createNanoIconSet,
} from 'react-native-nano-icons'
import type Svg from 'react-native-svg'

import {useTheme} from '#/alf'
import {type Props, sizes} from '#/components/icons/common'
import {
  glyphMaps,
  type IconSet,
  type NanoGlyphName,
} from '#/components/icons/glyphMaps'
import {type IconWithSvgMeta} from '#/components/icons/TEMPLATE'
import {IS_INTERNAL} from '#/env'
/*
 * Each set is typed by its own glyph names, so widen the components to accept
 * any name. The native renderers put `style` in an array, so a style array is
 * fine too.
 */
const iconSets = {
  ui: createNanoIconSet(glyphMaps.ui),
  brands: createNanoIconSet(glyphMaps.brands),
  community: createNanoIconSet(glyphMaps.community),
} as unknown as Record<
  IconSet,
  React.ComponentType<
    Omit<
      React.ComponentProps<ReturnType<typeof createNanoIconSet>>,
      'name' | 'style'
    > & {
      name: string
      style?: StyleProp<ViewStyle>
    }
  >
>

/**
 * A glyphmap entry: the advance width and one `[codepoint, color]` pair per
 * colour layer.
 */
type GlyphEntry = [number, [number, string][]]

/**
 * Icon font families that nano-icons reports missing from the native binary,
 * so their glyphs would render blank. The binary was built with different
 * icon fonts than the running JS: a dev client built from an older commit, or
 * a TestFlight build running a per-PR OTA update. Those updates only compare
 * the fingerprint against the PR's base commit, but install on any TestFlight
 * binary with the same app version.
 */
const missingFonts = new Set<string>()
const missingFontListeners = new Set<() => void>()

if (IS_INTERNAL) {
  addFontIntegrityListener((issue, status) => {
    if (status === 'found') {
      missingFonts.add(issue.family)
      console.warn(
        `Icon font "${issue.fontFamily}" doesn't match this dev client, so its icons render with react-native-svg. ` +
          'Rebuild the dev client to render them as glyphs.',
      )
    } else {
      missingFonts.delete(issue.family)
    }
    for (const listener of missingFontListeners) listener()
  })
}

function subscribeToMissingFonts(listener: () => void) {
  missingFontListeners.add(listener)
  return () => {
    missingFontListeners.delete(listener)
  }
}

function useIsFontMissingInternal(family: string) {
  return useSyncExternalStore(subscribeToMissingFonts, () =>
    missingFonts.has(family),
  )
}

function useIsFontMissingProduction(_family: string) {
  return false
}

/**
 * Whether an icon font is missing from the native binary, so that its icons
 * should render with react-native-svg. Always false in production, where
 * `fingerprint.config.js` makes any font change a native build, which also
 * keeps the subscription out of production renders.
 */
const useIsFontMissing = IS_INTERNAL
  ? useIsFontMissingInternal
  : useIsFontMissingProduction

/**
 * Sentry's babel plugin (`annotateReactComponents` in `metro.config.ts`) adds
 * these to most JSX elements, icons included. Sentry reads them off the
 * element's props, so the glyph can drop them rather than fall back to SVG.
 */
function isSentryAnnotation(prop: string) {
  return prop.startsWith('data-sentry-') || prop.startsWith('dataSentry')
}

const reportedFallbacks = new Set<string>()

/**
 * Falling back to SVG for a prop the glyph does not support is correct, but
 * silently gives up the glyph's performance. Say so once per icon and prop.
 */
function warnFallback(name: string, prop: string) {
  const key = `${name}:${prop}`
  if (reportedFallbacks.has(key)) return
  reportedFallbacks.add(key)
  console.warn(
    `${name} renders with react-native-svg instead of its font glyph because of the \`${prop}\` prop. ` +
      'Avoid this prop on icons, or extend `withNanoGlyph` to support it.',
  )
}

/**
 * Lets a TEMPLATE factory render its icon as a single glyph from the icon
 * font instead of SvgView + Group + Path. Codegen passes the glyph for icons
 * whose glyph matches the SVG icon; without one, the SVG icon is returned
 * unchanged.
 *
 * The glyph covers the props icons are used with in practice. Anything it
 * cannot reproduce - a `gradient`, a `ref` (which must point at the `Svg`), a
 * `height` that differs from the width, or any other SVG prop - renders the
 * SVG icon instead, so the prop contract and the `svgPaths` metadata read by
 * `@bsky.app/peek-menu` stay exactly those of the SVG icon. In development
 * and TestFlight, so does every icon of a font that the binary lacks.
 */
export function withNanoGlyph(
  SvgIcon: IconWithSvgMeta,
  {
    glyph: name,
    layered,
  }: {
    glyph: NanoGlyphName | undefined
    /**
     * Whether the icon keeps the paint roles of its SVG elements, like
     * `createSVG`, instead of being filled entirely like
     * `createSinglePathSVG`.
     */
    layered: boolean
  },
): IconWithSvgMeta {
  if (!name) return SvgIcon

  const iconSet = (Object.keys(glyphMaps) as IconSet[]).find(
    set => name in glyphMaps[set].i,
  )!
  const NanoIconSet = iconSets[iconSet]
  const fontFamily = glyphMaps[iconSet].m.f
  const glyphMap = glyphMaps[iconSet].i as unknown as Record<string, GlyphEntry>
  const layers = glyphMap[name][1].map(([, color]) => color)

  const Icon = forwardRef<Svg, Props>(function NanoIcon(props, ref) {
    const t = useTheme()
    const fontMissing = useIsFontMissing(fontFamily)
    const {
      fill,
      size,
      style,
      width,
      height,
      testID,
      gradient,
      /*
       * Only the SVG needs this, on web. nano-icons (1.1.0+) hides an
       * unlabelled glyph from screen readers by default.
       */
      'aria-hidden': _ariaHidden,
      ...rest
    } = props

    /*
     * Mirrors useCommonSVGProps: an explicit `size` token wins, then a raw
     * `width`, then the default. `fill` wins over a color inherited via style.
     */
    const resolvedSize = Number(size ? sizes[size] : width || sizes.md)

    if (gradient || fontMissing) {
      return <SvgIcon {...props} ref={ref} />
    }
    const unsupported =
      ref != null
        ? 'ref'
        : height !== undefined && Number(height) !== resolvedSize
          ? 'height'
          : Object.keys(rest).find(
              key =>
                rest[key as keyof typeof rest] !== undefined &&
                !isSentryAnnotation(key),
            )
    if (unsupported) {
      if (__DEV__) warnFallback(name, unsupported)
      return <SvgIcon {...props} ref={ref} />
    }

    const resolvedFill = (fill ||
      StyleSheet.flatten(style)?.color ||
      t.palette.primary_500) as ColorValue

    /*
     * Icons historically accept text styles (to inherit `color`), but the
     * glyph container is a View. Only layout props are meaningful here.
     */
    const viewStyle = style as StyleProp<ViewStyle>

    return (
      /*
       * With no accessibilityLabel, nano-icons (1.1.0+) hides the glyph from
       * screen readers, like the SVG icons. These sit inside buttons that
       * carry their own label.
       */
      <NanoIconSet
        name={name}
        size={resolvedSize}
        /*
         * Layered icons keep their paint roles: layers painted `currentColor`
         * take the icon fill and the others keep their fixed colour, e.g. the
         * white tick in `VerifiedCheck`. Other icons are filled entirely, as
         * `createSinglePathSVG` ignores the source colour.
         */
        color={
          layered
            ? layers.map(color =>
                color === 'currentColor' ? resolvedFill : color,
              )
            : resolvedFill
        }
        /*
         * Passed through unflattened, so that a stable style keeps nano's
         * memo comparator effective.
         */
        style={viewStyle}
        testID={testID}
        /*
         * The SVG icons are sized in raw points and never scaled with the
         * system font setting, so opt out to keep layout identical.
         */
        allowFontScaling={false}
      />
    )
  }) as IconWithSvgMeta

  Icon.svgPaths = SvgIcon.svgPaths
  Icon.svgViewBox = SvgIcon.svgViewBox
  Icon.svgStrokeWidth = SvgIcon.svgStrokeWidth
  /*
   * The symbol sets in `app.config.js` are built from the same SVGs, so a
   * glyph's name is also its native symbol's, e.g. for `InlineMenu`.
   */
  Icon.glyph = name
  return Icon
}
