import {View} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, ThemeProvider, useTheme, utils, web} from '#/alf'
import {contrastRatio} from '#/alf/util/colorGeneration'
import {type AppMetric} from '#/components/atmosphere/apps/utils'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {useAtmosphereMetricContext} from '#/components/atmosphere/metrics/context'
import {Button} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import * as Gallery from '#/components/Gallery'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppFollowers} from './AppCardParts'
import {AppDialog} from './AppDialog'
import {useAtmosphereAppCategories} from './categories'

const LOGO_SIZE = 60
const LOGO_SHADOW = '0 2px 8px rgba(0, 0, 0, 0.3)'
/** Also the featured apps skeleton's height. */
export const APP_FEATURED_CARD_MIN_HEIGHT = 320
/** The card's width in a carousel. */
export const APP_FEATURED_CARD_WIDTH = 340
/**
 * Profile banners are 3:1. The box is a little deeper than that, trimming the
 * banner's sides slightly, so it reaches down behind the logo and name.
 */
const BANNER_ASPECT_RATIO = 2
/** How strongly the banner shows through the card's color. */
const BANNER_OPACITY = 0.6
/** How much taller the gradient behind the details grows on hover. */
const GRADIENT_HOVER_SCALE = 1.5
/** Eases out, so the gradient rises quickly and settles. */
const GRADIENT_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)'

/** The appview only sends `#rrggbb`, but the alpha math below relies on it. */
const HEX_COLOR = /^#[0-9a-f]{6}$/i

/** The app's color from its listing, if it's a valid hex color. */
function getOverlayColor({
  overlayColor,
}: app.bsky.unspecced.getAtmosphereApps.AppCard) {
  return overlayColor && HEX_COLOR.test(overlayColor) ? overlayColor : undefined
}

/**
 * A featured app: its banner fills the top of the card, in grayscale over the
 * card's color, with the details over it. The entire card opens the app's
 * detail sheet.
 */
export function AppFeaturedCard({
  app,
  metric,
  focusProps,
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
  focusProps?: Gallery.ItemFocusProps
}) {
  const {t: l} = useLingui()
  const overlayColor = getOverlayColor(app)
  /*
   * The details sit on the card's own color, so they use whichever theme's
   * text reads best on it, and the dark theme without one. The card's border
   * follows the app theme like other cards.
   */
  const lightTheme = useTheme('light')
  const darkTheme = useTheme('dark')
  const themeName =
    overlayColor &&
    (contrastRatio(overlayColor, lightTheme.atoms.text.color) ?? 0) >
      (contrastRatio(overlayColor, darkTheme.atoms.text.color) ?? 0)
      ? 'light'
      : 'dark'
  const t = themeName === 'light' ? lightTheme : darkTheme
  const appTheme = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const categories = useAtmosphereAppCategories()
  const category = categories.find(({key}) => key === app.category)?.label
  const control = useDialogControl()
  const reducedMotion = useReducedMotion()
  const {
    state: hovered,
    onIn: onHoverIn,
    onOut: onHoverOut,
  } = useInteractionState()
  const base = overlayColor ?? t.atoms.bg.backgroundColor
  const cursorStyle = Gallery.useItemCursorStyle()

  if (!app.title) return null

  /*
   * Translucent text color, so the quieter labels take on the card's color.
   * The theme's gray reads as a cold blue on a warm color.
   */
  const subtleColor = utils.alpha(t.atoms.text.color, 0.7)
  const bannerBox = {
    top: 0,
    left: 0,
    right: 0,
    aspectRatio: BANNER_ASPECT_RATIO,
  }

  return (
    <ThemeProvider theme={themeName}>
      <Button
        testID="appCard"
        label={l`View details for ${app.title}`}
        accessibilityHint=""
        onPress={() => {
          if (metricContext) {
            ax.metric('atmosphere:appCard:detailsOpened', {
              ...metricContext,
              ...metric,
            })
          }
          control.open()
        }}
        ref={focusProps?.focusRef}
        tabIndex={focusProps?.tabIndex}
        onFocus={focusProps?.onFocus}
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        style={[
          a.flex_grow,
          a.w_full,
          // Fills a stretched card, as in a gallery.
          a.align_stretch,
          a.overflow_hidden,
          a.rounded_lg,
          a.border,
          // The card's own color, or the app theme's border without one.
          overlayColor
            ? {borderColor: overlayColor}
            : hovered
              ? appTheme.atoms.border_contrast_medium
              : appTheme.atoms.border_contrast_low,
          {minHeight: APP_FEATURED_CARD_MIN_HEIGHT, backgroundColor: base},
          cursorStyle,
        ]}>
        <View style={[a.flex_1, a.justify_end]}>
          {app.banner ? (
            <View
              accessible={false}
              importantForAccessibility="no-hide-descendants"
              /*
               * The blend only sees its nearest stacking context, and every
               * View is one on web, so this one carries the color to blend
               * the banner with.
               */
              style={[a.absolute, a.inset_0, {backgroundColor: base}]}>
              <View
                style={[
                  a.absolute,
                  bannerBox,
                  {opacity: BANNER_OPACITY, mixBlendMode: 'luminosity'},
                ]}>
                <Image
                  source={app.banner}
                  contentFit="cover"
                  accessibilityIgnoresInvertColors
                  style={[a.absolute, a.inset_0]}
                />
              </View>
              {/* Melts the banner's lower edge into the card's color. */}
              <LinearGradient
                colors={[utils.alpha(base, 0), base]}
                locations={[0.5, 1]}
                style={[a.absolute, bannerBox]}
              />
            </View>
          ) : undefined}

          <View>
            <View
              pointerEvents="none"
              style={[
                a.absolute,
                a.inset_0,
                {
                  top: -32,
                  // Grows upward over the banner on hover.
                  transformOrigin: 'bottom',
                  transform: [{scaleY: hovered ? GRADIENT_HOVER_SCALE : 1}],
                },
                !reducedMotion &&
                  web({
                    transitionProperty: 'transform',
                    transitionDuration: '400ms',
                    transitionTimingFunction: GRADIENT_EASING,
                  }),
              ]}>
              <LinearGradient
                colors={[
                  utils.alpha(base, 0),
                  utils.alpha(base, 0.15),
                  utils.alpha(base, 0.55),
                  utils.alpha(base, 0.9),
                  base,
                ]}
                /*
                 * Light behind the logo and name, where the banner shows
                 * through, and close to solid by the description.
                 */
                locations={[0, 0.3, 0.5, 0.7, 1]}
                style={[a.absolute, a.inset_0]}
              />
            </View>
            <View style={[a.gap_md, a.p_lg]}>
              <View style={[a.flex_row, a.align_center, a.gap_md]}>
                {app.logo ? (
                  <View
                    style={[
                      a.relative,
                      a.rounded_md,
                      // Lifts the logo off the card.
                      {
                        width: LOGO_SIZE,
                        height: LOGO_SIZE,
                        boxShadow: LOGO_SHADOW,
                      },
                    ]}>
                    <Image
                      source={app.logo}
                      contentFit="cover"
                      accessible={false}
                      style={[
                        a.rounded_md,
                        {width: LOGO_SIZE, height: LOGO_SIZE},
                      ]}
                    />
                    <MediaInsetBorder style={[a.rounded_md]} />
                  </View>
                ) : undefined}
                <View style={[a.flex_1, a.gap_2xs]}>
                  <Text
                    emoji
                    numberOfLines={1}
                    style={[
                      a.text_2xl,
                      a.font_bold,
                      a.leading_tight,
                      t.atoms.text,
                    ]}>
                    {app.title}
                  </Text>
                  {category ? (
                    <Text
                      numberOfLines={1}
                      style={[a.text_sm, a.leading_snug, {color: subtleColor}]}>
                      {category}
                    </Text>
                  ) : undefined}
                </View>
              </View>
              {app.description ? (
                <Text
                  emoji
                  numberOfLines={3}
                  style={[
                    a.text_sm,
                    a.leading_snug,
                    t.atoms.text,
                    {minHeight: 60},
                  ]}>
                  {app.description}
                </Text>
              ) : undefined}
              <AppFollowers
                profile={app.profile}
                size="md"
                color={subtleColor}
                borderColor={base}
              />
            </View>
          </View>
        </View>
      </Button>
      {/* The sheet leaves the card, so it takes the app's own theme. */}
      <AppThemeProvider>
        <AppDialog control={control} app={app} metric={metric} />
      </AppThemeProvider>
    </ThemeProvider>
  )
}
