import {View} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {type AppMetric} from '#/screens/Atmosphere/metrics/apps'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {AvatarStack} from '#/components/AvatarStack'
import {Button} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import {shouldShowKnownFollowers} from '#/components/KnownFollowers'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {useAtmosphereAppCategories} from './appCategories'
import {AppDialog} from './AppDialog'

const LOGO_SIZE = 52
const AVATAR_SIZE = 24
/**
 * Fits most two-digit ranks, so the logos line up down a ranked list. Ranks
 * are right-aligned, so each sits the row's gap from its logo.
 */
const RANK_WIDTH = 16

/**
 * An app as a row in the apps listing: logo, name and category, a line of
 * description, and the viewer's follows who follow it. The entire row opens
 * the app's detail sheet.
 */
export function AppListCard({
  app,
  metric,
  rank,
}: {
  app: app.bsky.unspecced.getAtmosphereApps.AppCard
  metric: AppMetric
  /** The app's place in a ranked list, shown before its logo. */
  rank?: number
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const control = useDialogControl()
  const categories = useAtmosphereAppCategories()
  const category = categories.find(({key}) => key === app.category)?.label
  const knownFollowers = app.profile?.viewer?.knownFollowers

  if (!app.title) return null

  return (
    <>
      <Button
        testID="appListCard"
        label={l`View details for ${app.title}`}
        accessibilityHint=""
        onPress={() => {
          if (metricContext) {
            ax.metric('atmosphere:app:detailsOpened', {
              ...metricContext,
              ...metric,
            })
          }
          control.open()
        }}
        style={[a.w_full]}>
        {({hovered, pressed}) => {
          const bg = hovered || pressed ? t.atoms.bg_contrast_25 : t.atoms.bg
          return (
            <View
              style={[
                a.flex_1,
                a.flex_row,
                a.align_center,
                a.gap_md,
                a.px_lg,
                a.py_sm,
                bg,
              ]}>
              {rank !== undefined ? (
                <Text
                  style={[
                    a.text_md,
                    a.font_bold,
                    a.text_right,
                    t.atoms.text_contrast_medium,
                    {minWidth: RANK_WIDTH},
                  ]}>
                  {rank}
                </Text>
              ) : undefined}
              <View
                style={[
                  a.rounded_md,
                  a.overflow_hidden,
                  t.atoms.bg_contrast_50,
                  {width: LOGO_SIZE, height: LOGO_SIZE},
                ]}>
                {app.logo ? (
                  <>
                    <Image
                      source={app.logo}
                      contentFit="cover"
                      accessible={false}
                      style={[a.absolute, a.inset_0]}
                    />
                    <MediaInsetBorder style={[a.rounded_md]} />
                  </>
                ) : undefined}
              </View>
              <View style={[a.flex_1, a.gap_2xs]}>
                <Text
                  emoji
                  numberOfLines={1}
                  style={[a.text_md, a.leading_snug]}>
                  <Text emoji style={[a.text_md, a.font_bold, t.atoms.text]}>
                    {app.title}
                  </Text>
                  {category ? (
                    <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
                      {` · ${category}`}
                    </Text>
                  ) : undefined}
                </Text>
                {app.description ? (
                  <Text
                    emoji
                    numberOfLines={1}
                    style={[
                      a.text_sm,
                      a.leading_snug,
                      t.atoms.text_contrast_medium,
                    ]}>
                    {app.description}
                  </Text>
                ) : undefined}
              </View>
              {knownFollowers && shouldShowKnownFollowers(knownFollowers) ? (
                <AvatarStack
                  profiles={knownFollowers.followers.slice(0, 3)}
                  size={AVATAR_SIZE}
                  backgroundColor={bg.backgroundColor}
                />
              ) : undefined}
            </View>
          )
        }}
      </Button>
      <AppDialog control={control} app={app} metric={metric} />
    </>
  )
}
