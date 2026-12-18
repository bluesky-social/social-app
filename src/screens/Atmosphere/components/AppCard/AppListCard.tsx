import {View} from 'react-native'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {formatCount} from '#/view/com/util/numeric/format'
import {type AppMetric} from '#/screens/Atmosphere/metrics/apps'
import {atoms as a, useTheme} from '#/alf'
import {useAtmosphereMetricContext} from '#/components/atmosphere/metrics/context'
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
/** `AvatarStack`'s default overlap. */
const AVATAR_OVERLAP = AVATAR_SIZE / 3
const MAX_FACES = 3
const RANK_SIZE = 24
/** How far the rank badge hangs off the logo's top-left corner. */
const RANK_OFFSET = -6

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
  /** The app's place in a ranked list, shown as a badge on its logo. */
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
            ax.metric('atmosphere:appCard:detailsOpened', {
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
              <View>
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
                {rank !== undefined ? (
                  <View
                    style={[
                      a.absolute,
                      a.align_center,
                      a.justify_center,
                      a.rounded_full,
                      {
                        top: RANK_OFFSET,
                        left: RANK_OFFSET,
                        minWidth: RANK_SIZE,
                        height: RANK_SIZE,
                        paddingHorizontal: 4,
                        borderWidth: 1.5,
                      },
                      t.atoms.bg_contrast_25,
                      t.atoms.border_contrast_low,
                      t.atoms.shadow_sm,
                    ]}>
                    <Text
                      style={[
                        a.text_xs,
                        a.font_bold,
                        t.atoms.text,
                        {lineHeight: RANK_SIZE - 3},
                      ]}>
                      {l({
                        message: `#${rank}`,
                        comment: 'Rank of an app in a ranked list, e.g. “#1”.',
                      })}
                    </Text>
                  </View>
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
                <KnownFollowersPile
                  followers={knownFollowers.followers}
                  count={knownFollowers.count}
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

/**
 * Up to three faces of the viewer's follows who follow the app, each over the
 * one before. With more, two faces and a "+n" circle for the rest, on top.
 * Like `ActionButton.FacePile`, at this row's size.
 */
function KnownFollowersPile({
  followers,
  count,
  backgroundColor,
}: {
  followers: app.bsky.actor.defs.ProfileViewBasic[]
  /** Every known follower, of which `followers` is a sample. */
  count: number
  /** Rings each face, so it matches the row's hover state. */
  backgroundColor: string
}) {
  const t = useTheme()
  const {i18n} = useLingui()
  const total = Math.max(count, followers.length)
  const overflow = total > MAX_FACES
  const shown = followers.slice(0, overflow ? MAX_FACES - 1 : MAX_FACES)

  return (
    <View
      style={[a.flex_row, a.align_center]}
      accessible={false}
      pointerEvents="none">
      <AvatarStack
        profiles={shown}
        size={AVATAR_SIZE}
        overlap={AVATAR_OVERLAP}
        backgroundColor={backgroundColor}
        lastOnTop
      />
      {overflow && (
        <View
          style={[
            a.align_center,
            a.justify_center,
            a.rounded_full,
            t.atoms.bg_contrast_300,
            {
              // Stretches into an oval for wider counts, e.g. "+55".
              minWidth: AVATAR_SIZE,
              height: AVATAR_SIZE,
              paddingHorizontal: 3,
              marginLeft: -AVATAR_OVERLAP,
              borderWidth: 1,
              borderColor: backgroundColor,
              /*
               * The stack's faces are z-indexed but it doesn't isolate them,
               * so this needs to outrank them to sit on top.
               */
              zIndex: MAX_FACES,
            },
          ]}>
          <Text style={[a.text_2xs, a.font_bold, t.atoms.text_contrast_high]}>
            +{formatCount(i18n, total - shown.length)}
          </Text>
        </View>
      )}
    </View>
  )
}
