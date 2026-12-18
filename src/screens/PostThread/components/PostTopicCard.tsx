import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {makeTopicLink} from '#/lib/routes/links'
import {useRecentTopic} from '#/view/com/composer/topics/recentTopics'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronRightIcon} from '#/components/icons/Chevron'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'

export function PostTopicCard({topic}: {topic: string}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const count = useRecentTopic(topic)?.postCount
  const countLabel =
    count === undefined
      ? undefined
      : plural(count, {
          one: '# post',
          other: `${formatCount(i18n, count)} posts`,
        })
  const label = countLabel
    ? l`More in this topic: ${topic}, ${countLabel}`
    : l`More in this topic: ${topic}`

  return (
    <Link
      testID="postTopicCard"
      to={makeTopicLink(topic)}
      label={label}
      style={[
        a.gap_md,
        a.mt_md,
        a.px_md,
        a.py_sm,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
      ]}
      hoverStyle={t.atoms.bg_contrast_25}>
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {l`More in this topic`}
        </Text>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <Text
            numberOfLines={1}
            style={[a.flex_shrink, a.text_md, a.font_semi_bold]}>
            {topic}
          </Text>
          {countLabel && (
            <Text
              numberOfLines={1}
              style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {l`· ${countLabel}`}
            </Text>
          )}
        </View>
      </View>
      <ChevronRightIcon
        aria-hidden
        size="sm"
        fill={t.atoms.text_contrast_low.color}
      />
    </Link>
  )
}
