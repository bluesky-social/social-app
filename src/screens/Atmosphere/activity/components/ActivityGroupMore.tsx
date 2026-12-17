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

/** How many icons the row shows. */
const MAX_ICONS = 3
/** How many of its items the row names. */
const MAX_NAMES = 2
const ICON_SIZE = 36
const ICON_OVERLAP = 12
/** Sets each icon apart from the one it overlaps. */
const ICON_RING = 2

type Publication = app.bsky.embed.external.ViewArticlePublication

/** The publication whose icon stands for an item: itself, or an article's. */
function getPublication({uri, content}: ActivityGroupItem) {
  switch (content.type) {
    case 'publication':
      return {uri, view: content.view}
    case 'article':
      return content.view.publisher && {uri, view: content.view.publisher}
    case 'gallery':
    case 'livestream':
      return undefined
  }
}

/** The picture `PublicationIcon` ends up showing for a publication. */
function getPicture(view: Publication) {
  return view.logo ?? getPublicationAuthor(view)?.avatar ?? view.uri
}

/**
 * Part of an actor group, below its cards: one row that counts the items it
 * stands for, shows and names a few of them, and opens them all.
 */
export function ActivityGroupMore({
  row,
  type,
  items,
  uris,
}: {
  row: ActivityCardRow
  type: 'article' | 'publication'
  /** The hydrated items the row stands for, which it can show and name. */
  items: ActivityGroupItem[]
  /** Every subject the row opens. Only some are hydrated, as `items`. */
  uris: string[]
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

  const count = uris.length
  if (!count) return null

  // The row has no mask to click through, so it leaves blurred items out.
  const visible = items.filter(item => !item.moderation.blur)
  // Articles share their publication's icon; show each picture once.
  const pictures = new Set<string>()
  const icons = visible
    .flatMap(item => getPublication(item) ?? [])
    .filter(publication => {
      const picture = getPicture(publication.view)
      if (pictures.has(picture)) return false
      pictures.add(picture)
      return true
    })
    .slice(0, MAX_ICONS)
  const names = visible
    .map(item => item.content.view.title.trim())
    .filter(Boolean)
    .slice(0, MAX_NAMES)

  const title = {
    article: l({
      message: plural(count, {
        one: '# more article',
        other: '# more articles',
      }),
      comment: 'Below a few of someone’s articles, opens the rest of them.',
    }),
    publication: l({
      message: plural(count, {
        one: '# more publication',
        other: '# more publications',
      }),
      comment:
        'Below one of the publications someone subscribed to, opens the rest of them.',
    }),
  }[type]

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
            'Names a few articles or publications in a list, then counts the others, e.g. “Lab Notes, The Tropopause and 4 more”.',
        })
      : list

  return (
    <View
      testID="activityGroupMore"
      style={[
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        hovered ? t.atoms.border_contrast_medium : t.atoms.border_contrast_low,
      ]}>
      <CardBackgroundTint />
      <Link
        testID="activityGroupListMore"
        to={makeActivityListLink(uris)}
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
            source: 'moreRow',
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
