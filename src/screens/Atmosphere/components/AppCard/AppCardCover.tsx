import {View} from 'react-native'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {type AppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {AtmosphereGlowBackground} from '#/components/atmosphere/AtmosphereBackground'
import {ButtonText} from '#/components/Button'
import {type ItemFocusProps} from '#/components/Gallery'
import {Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {AppFollowers} from './AppCardParts'
import {useAtmosphereAppCategories} from './appCategories'

const LOGO_SIZE = 48

/**
 * An app card laid out like a gallery's `PhotoCard`: the banner fills the card
 * and the details sit over it. The logo and name open the app's profile, and
 * one button opens the app.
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
  const logPress = (
    event: 'atmosphere:app:websitePressed' | 'atmosphere:app:profilePressed',
  ) => {
    if (!metricContext) return
    ax.metric(event, {...metricContext, ...metric, source: 'featuredCard'})
  }
  const {title, url, profile} = app

  if (!title) return null

  const identity = (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      {app.logo ? (
        <View style={[a.relative, {width: LOGO_SIZE, height: LOGO_SIZE}]}>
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
            style={[
              a.text_sm,
              a.leading_snug,
              {color: t.palette.contrast_800},
            ]}>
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
          {minHeight: 300},
        ]}>
        <View
          accessible={false}
          importantForAccessibility="no-hide-descendants"
          style={[a.absolute, a.inset_0]}>
          <AtmosphereGlowBackground fadeDots={false} />
          {app.banner ? (
            <Image
              source={app.banner}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              style={[a.absolute, a.inset_0]}
            />
          ) : undefined}
        </View>

        <View>
          <View
            pointerEvents="none"
            style={[a.absolute, a.inset_0, {top: -96}]}>
            <LinearGradient
              colors={[
                utils.alpha(t.atoms.bg.backgroundColor, 0),
                utils.alpha(t.atoms.bg.backgroundColor, 0.15),
                utils.alpha(t.atoms.bg.backgroundColor, 0.55),
                utils.alpha(t.atoms.bg.backgroundColor, 0.85),
                utils.alpha(t.atoms.bg.backgroundColor, 0.96),
              ]}
              locations={[0, 0.2, 0.45, 0.75, 1]}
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
                onPress={() => logPress('atmosphere:app:profilePressed')}
                ref={url ? undefined : focusProps?.focusRef}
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
                <AppFollowers profile={profile} />
              </View>
              {url ? (
                <Link
                  testID="featuredAppVisit"
                  to={url}
                  label={l`Visit the ${title} website`}
                  size="small"
                  color="secondary_inverted"
                  onPress={() => logPress('atmosphere:app:websitePressed')}
                  ref={focusProps?.focusRef}
                  tabIndex={focusProps?.tabIndex}
                  onFocus={focusProps?.onFocus}>
                  <ButtonText>
                    {l({
                      message: 'Open',
                      comment:
                        'Button on a featured app that opens the app’s website. Keep it short.',
                    })}
                  </ButtonText>
                </Link>
              ) : undefined}
            </View>
          </View>
        </View>
      </View>
    </ThemeProvider>
  )
}
