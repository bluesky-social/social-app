import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeActivityListLink} from '#/screens/Atmosphere/activity/links'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {CardBackgroundTint} from '#/components/atmosphere/CardBackgroundTint'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/utils'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronRightIcon} from '#/components/icons/Chevron'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'
import {type ActivityCardRow, type ActivityGroupItem} from '../rows'

/** How many of the other publications the row shows the icons of. */
const MAX_ICONS = 3
/** How many of the other publications the row names. */
const MAX_NAMES = 2
const ICON_SIZE = 36
const ICON_OVERLAP = 12
/** Sets each icon apart from the one it overlaps. */
const ICON_RING = 2

type Publication = app.bsky.embed.external.ViewArticlePublication

/**
 * The rest of a group of publications, below its lead card: one row that
 * counts the others, shows and names a few of them, and opens them all.
 */
export function ActivityGroupMorePublications({
  row,
  groupItems,
}: {
  row: ActivityCardRow
  /** The row's `groupItems`, starting with the lead card's. */
  groupItems: ActivityGroupItem[]
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const haptics = useHaptics()
  const metricContext = useAtmosphereMetricContext()
  const {
    state: hovered,
    onIn: onHoverIn,
    onOut: onHoverOut,
  } = useInteractionState()

  const [lead, ...rest] = groupItems
  // Only some subjects are hydrated, so the group can hold more than `rest`.
  const remaining = (
    row.subjectUris ?? groupItems.map(item => item.uri)
  ).filter(uri => uri !== lead.uri)
  const count = remaining.length

  if (!count) return null

  // The row has no mask to click through, so it leaves blurred items out.
  const publications = rest.flatMap(item =>
    item.content.type === 'publication' && !item.moderation.blur
      ? [{uri: item.uri, view: item.content.view}]
      : [],
  )
  const icons = publications.slice(0, MAX_ICONS)
  const names = publications
    .map(publication => publication.view.title.trim())
    .filter(Boolean)
    .slice(0, MAX_NAMES)

  const title = l({
    message: plural(count, {
      one: '# more publication',
      other: '# more publications',
    }),
    comment:
      'Below one of the publications someone subscribed to, opens the rest of them.',
  })

  const list = names.join(', ')
  const unnamed = count - names.length
  const subtitle =
    names.length && unnamed > 0
      ? l({
          message: plural(unnamed, {
            one: `${list} and # more`,
            other: `${list} and # more`,
          }),
          comment:
            'Names a few publications in a list, then counts the others, e.g. “Lab Notes, The Tropopause and 4 more”.',
        })
      : list

  return (
    <View
      testID="activityGroupList"
      style={[
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        hovered ? t.atoms.border_contrast_medium : t.atoms.border_contrast_low,
        // Sits as closely under the lead card as cards in a stack.
        {marginTop: a.gap_sm.gap - a.gap_md.gap},
      ]}>
      <CardBackgroundTint />
      <Link
        testID="activityGroupListMore"
        to={makeActivityListLink(remaining)}
        label={[title, subtitle].filter(Boolean).join(', ')}
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        onPress={() => {
          haptics.tap()
          if (!metricContext) return
          ax.metric('atmosphere:activity:viewAll', {
            ...metricContext,
            subjectCount: count,
            collection: row.collection,
          })
        }}
        style={[
          a.flex_row,
          a.align_center,
          a.justify_start,
          a.gap_md,
          a.py_md,
          a.px_lg,
        ]}>
        {icons.length > 0 && <Icons publications={icons} />}
        <View style={[a.flex_1, a.gap_2xs]}>
          <Text
            testID="activityGroupListTitle"
            numberOfLines={1}
            style={[a.text_md, a.font_bold, a.leading_snug, t.atoms.text]}>
            {title}
          </Text>
          {!!subtitle && (
            <Text
              testID="activityGroupListNames"
              emoji
              numberOfLines={1}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              {subtitle}
            </Text>
          )}
        </View>
        <ChevronRightIcon size="sm" fill={t.atoms.text_contrast_medium.color} />
      </Link>
    </View>
  )
}

/** Overlapping publication icons, the first on top, as in `AvatarStack`. */
function Icons({
  publications,
}: {
  publications: {uri: string; view: Publication}[]
}) {
  const t = useTheme()
  return (
    <View
      testID="activityGroupListIcons"
      // Lines the first icon up with the card's padding, not its ring.
      style={[a.flex_row, a.align_center, {marginLeft: -ICON_RING}]}>
      {publications.map(({uri, view}, i) => (
        <View
          key={uri}
          style={[
            {
              marginLeft: i ? -ICON_OVERLAP : 0,
              borderWidth: ICON_RING,
              borderRadius: a.rounded_sm.borderRadius + ICON_RING,
              // Close to the card's tinted background.
              borderColor: t.atoms.bg_contrast_25.backgroundColor,
              zIndex: publications.length - i,
            },
          ]}>
          <PublicationIcon
            view={view}
            size={ICON_SIZE}
            author={getPublicationAuthor(view)}
          />
        </View>
      ))}
    </View>
  )
}
