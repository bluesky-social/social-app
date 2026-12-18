import {View} from 'react-native'
import {Image} from 'expo-image'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {
  getMoreRowImages,
  type MoreRowImage,
} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {makeActivityListLink} from '#/screens/Atmosphere/ActivityTab/data/links'
import {
  type ActivityCardRow,
  type ActivityGroupItem,
} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {atoms as a, useTheme} from '#/alf'
import {
  CardBackgroundTint,
  useCardBackgroundColor,
} from '#/components/atmosphere/CardBackgroundTint'
import {useAtmosphereMetricContext} from '#/components/atmosphere/metrics/context'
import {PublicationIcon} from '#/components/atmosphere/standardSite/PublicationIcon'
import {getPublicationAuthor} from '#/components/atmosphere/standardSite/utils'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronRightIcon} from '#/components/icons/Chevron'
import {Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'

/** How many of its items the row names. */
const MAX_NAMES = 2
const IMAGE_SIZE = 36
const IMAGE_OVERLAP = 12
/** Sets each image apart from the one it overlaps. */
const IMAGE_RING = 2

/**
 * Part of an actor group, below its compact cards: one row that counts the
 * items it stands for, shows and names a few of them, and opens them all.
 */
export function MoreRow({
  row,
  position,
  uris,
  items,
}: {
  row: ActivityCardRow
  /** The group's position in its list. */
  position: number
  /** Every subject the row opens. Only some are hydrated, as `items`. */
  uris: string[]
  /** The drawable items the row stands for, which it can show and name. */
  items: ActivityGroupItem[]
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
  const images = getMoreRowImages(items)
  // The row has no mask to click through, so it leaves blurred items out.
  const names = items
    .filter(item => !item.moderation.blur)
    .map(item => item.content.view.title.trim())
    .filter(Boolean)
    .slice(0, MAX_NAMES)

  // A group is all one collection, so all one type.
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
    gallery: l({
      message: plural(count, {
        one: '# more gallery',
        other: '# more galleries',
      }),
      comment:
        'Below a few of someone’s photo galleries, opens the rest of them.',
    }),
    // Livestreams only show in the live now row.
    livestream: '',
  }[row.content.type]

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
            'Names a few articles, publications or galleries in a list, then counts the others, e.g. “Lab Notes, The Tropopause and 4 more”.',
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
          ax.metric('atmosphere:activity:group:viewAll', {
            ...metricContext,
            subjectCount: count,
            position,
            activityCollection: row.collection,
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
        {images.length > 0 && <ImageStack images={images} />}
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

/** Overlapping rounded-square images, the first on top, as in `AvatarStack`. */
function ImageStack({images}: {images: MoreRowImage[]}) {
  const t = useTheme()
  const cardBackgroundColor = useCardBackgroundColor()
  return (
    <View
      testID="activityGroupListImages"
      // Lines the first image up with the card's padding, not its ring.
      style={[a.flex_row, a.align_center, {marginLeft: -IMAGE_RING}]}>
      {images.map((image, i) => (
        <View
          key={image.key}
          style={[
            {
              marginLeft: i ? -IMAGE_OVERLAP : 0,
              borderWidth: IMAGE_RING,
              borderRadius: a.rounded_sm.borderRadius + IMAGE_RING,
              borderColor: cardBackgroundColor,
              zIndex: images.length - i,
            },
          ]}>
          {image.type === 'publication' ? (
            <PublicationIcon
              view={image.view}
              size={IMAGE_SIZE}
              author={getPublicationAuthor(image.view)}
            />
          ) : (
            <View
              style={[
                a.rounded_sm,
                a.overflow_hidden,
                t.atoms.bg_contrast_25,
                {width: IMAGE_SIZE, height: IMAGE_SIZE},
              ]}>
              <Image
                source={{uri: image.uri}}
                contentFit="cover"
                accessibilityIgnoresInvertColors
                style={[a.w_full, a.h_full]}
              />
              <MediaInsetBorder opaque style={[a.rounded_sm]} />
            </View>
          )}
        </View>
      ))}
    </View>
  )
}
