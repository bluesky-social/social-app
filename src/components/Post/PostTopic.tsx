import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import {useRoute} from '@react-navigation/native'

import {makeTopicLink} from '#/lib/routes/links'
import {topicKey} from '#/lib/strings/topics'
import {useTrendingTopicKeys} from '#/state/queries/search-topics'
import {atoms as a, useTheme} from '#/alf'
import {ArrowCornerDownRight_Stroke2_Corner3_Rounded as ArrowCornerIcon} from '#/components/icons/Arrow'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'

export function PostTopic({value}: {value: string}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const route = useRoute()
  const key = topicKey(value)
  const trending = useTrendingTopicKeys().has(key)
  const currentTopic =
    route.name === 'TopicFeed' && route.params && 'value' in route.params
      ? route.params.value
      : undefined
  const isCurrentTopic =
    typeof currentTopic === 'string' && topicKey(currentTopic) === key
  const textProps = {
    testID: 'postTopic',
    numberOfLines: 1,
    style: [
      a.flex_shrink,
      a.text_sm,
      a.leading_tight,
      trending
        ? [a.font_semi_bold, t.atoms.text]
        : [a.font_medium, t.atoms.text_contrast_high],
    ],
  }
  return (
    <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
      {trending ? (
        <TrendingIcon
          aria-hidden
          width={15}
          fill={t.palette.primary_500}
          style={a.flex_shrink_0}
        />
      ) : (
        <ArrowCornerIcon
          aria-hidden
          width={14}
          fill={t.atoms.text_contrast_medium.color}
          style={[a.flex_shrink_0, {transform: [{translateY: -2}]}]}
        />
      )}
      {isCurrentTopic ? (
        <Text {...textProps}>{value}</Text>
      ) : (
        <InlineLinkText
          {...textProps}
          to={makeTopicLink(value)}
          label={
            trending ? l`View trending topic ${value}` : l`View topic ${value}`
          }
          disableMismatchWarning
          onPress={event => event.stopPropagation()}>
          {value}
        </InlineLinkText>
      )}
    </View>
  )
}
