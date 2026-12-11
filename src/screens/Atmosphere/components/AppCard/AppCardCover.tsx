import {View} from 'react-native'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {type AppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {AtmosphereGlowBackground} from '#/components/atmosphere/AtmosphereBackground'
import {useImageTintColor} from '#/components/atmosphere/edgeColor'
import {Button, ButtonText} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import {type ItemFocusProps} from '#/components/Gallery'
import {Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppFollowers} from './AppCardParts'
import {useAtmosphereAppCategories} from './appCategories'
import {AppDialog} from './AppDialog'

const LOGO_SIZE = 48
const LOGO_SHADOW = '0 2px 8px rgba(0, 0, 0, 0.3)'
const MIN_HEIGHT = 280
/**
 * Profile banners are 3:1. The box is a little deeper than that, trimming the
 * banner's sides slightly, so it reaches down behind the logo and name.
 */
const BANNER_ASPECT_RATIO = 2
/** How strongly the banner shows through the card's color. */
const BANNER_OPACITY = 0.6

/**
 * An app card laid out like a gallery's `PhotoCard`: the banner fills the card
 * and the details sit over it. The card is a dark tint of the logo's color,
 * and the banner only lends it light and shade, so banners of every kind end
 * up looking like they belong to their app. The logo and name open the app's
 * profile, and one button opens the app's detail sheet.
 */
export function AppCardCover({
  app,
  metric,
  focusProps,
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
  focusProps?: ItemFocusProps
}) {
  const {t: l} = useLingui()
  /*
   * The details sit on the banner, so they always use the dark theme to stay
   * legible. The card's frame follows the app theme like other cards.
   */
  const t = useTheme('dark')
  const appTheme = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const categories = useAtmosphereAppCategories()
  const category = categories.find(({key}) => key === app.category)?.label
  const control = useDialogControl()
  const logProfilePress = () => {
    if (!metricContext) return
    ax.metric('atmosphere:app:profilePressed', {
      ...metricContext,
      ...metric,
      source: 'featuredCard',
    })
  }
  const openDetails = () => {
    if (metricContext) {
      ax.metric('atmosphere:app:detailsOpened', {...metricContext, ...metric})
    }
    control.open()
  }
  const {title, profile} = app
  const tint = useImageTintColor(app.logo)
  /* Until the logo's color is read, and for an app without a logo. */
  const base = tint ?? t.atoms.bg.backgroundColor

  if (!title) return null

  /*
   * Translucent white, so the quieter labels take on the card's color. The
   * theme's gray reads as a cold blue on a warm tint.
   */
  const subtleColor = utils.alpha(t.palette.white, 0.7)

  const bannerBox = {
    top: 0,
    left: 0,
    right: 0,
    aspectRatio: BANNER_ASPECT_RATIO,
  }

  const identity = (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      {app.logo ? (
        <View
          testID="appCardCoverLogo"
          style={[
            a.relative,
            a.rounded_md,
            /* Lifts the logo off a card tinted with the logo's own color. */
            {width: LOGO_SIZE, height: LOGO_SIZE, boxShadow: LOGO_SHADOW},
          ]}>
          <Image
            source={app.logo}
            contentFit="cover"
            accessible={false}
            style={[a.rounded_md, {width: LOGO_SIZE, height: LOGO_SIZE}]}
          />
          <MediaInsetBorder style={a.rounded_md} />
        </View>
      ) : undefined}
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text
          emoji
          numberOfLines={1}
          style={[
            a.text_lg,
            a.font_bold,
            a.leading_snug,
            {color: t.palette.white},
          ]}>
          {title}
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
  )

  return (
    <ThemeProvider theme="dark">
      <View
        testID="appCardCover"
        style={[
          a.flex_grow,
          a.w_full,
          a.justify_end,
          a.overflow_hidden,
          a.rounded_lg,
          a.border,
          appTheme.atoms.bg_contrast_25,
          appTheme.atoms.border_contrast_low,
          {minHeight: MIN_HEIGHT},
        ]}>
        <View
          testID="appCardCoverBackdrop"
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[a.absolute, a.inset_0, {backgroundColor: base}]}>
          {tint ? undefined : <AtmosphereGlowBackground fadeDots={false} />}
          {app.banner ? (
            <View
              testID="appCardCoverBanner"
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
          ) : undefined}
          {app.banner ? (
            /* Melts the banner's lower edge into the card's color. */
            <LinearGradient
              colors={[utils.alpha(base, 0), base]}
              locations={[0.7, 1]}
              style={[a.absolute, bannerBox]}
            />
          ) : undefined}
        </View>

        <View>
          <View
            pointerEvents="none"
            style={[a.absolute, a.inset_0, {top: -32}]}>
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
          <View style={[a.gap_sm, a.p_lg]}>
            {profile ? (
              <Link
                testID="featuredAppProfile"
                to={makeProfileLink(profile)}
                label={l`View ${title} profile`}
                accessibilityHint=""
                onPress={logProfilePress}
                tabIndex={focusProps?.tabIndex}
                onFocus={focusProps?.onFocus}>
                {identity}
              </Link>
            ) : (
              identity
            )}
            {app.description ? (
              <Text
                emoji
                numberOfLines={2}
                style={[a.text_sm, a.leading_snug, {color: t.palette.white}]}>
                {app.description}
              </Text>
            ) : undefined}
            <View style={[a.flex_row, a.align_center, a.gap_md]}>
              <View style={[a.flex_1]}>
                <AppFollowers profile={profile} color={subtleColor} />
              </View>
              <Button
                testID="featuredAppDetails"
                label={l`View details for ${title}`}
                size="small"
                color="secondary_inverted"
                onPress={openDetails}
                ref={focusProps?.focusRef}
                tabIndex={focusProps?.tabIndex}
                onFocus={focusProps?.onFocus}>
                <ButtonText>
                  {l({
                    message: 'Details',
                    comment:
                      'Button on a featured app that opens a sheet with the app’s details and website. Keep it short.',
                  })}
                </ButtonText>
              </Button>
            </View>
          </View>
        </View>
      </View>
      {/* The sheet leaves the card, so it takes the app's own theme. */}
      <AppThemeProvider>
        <AppDialog control={control} app={app} metric={metric} />
      </AppThemeProvider>
    </ThemeProvider>
  )
}
