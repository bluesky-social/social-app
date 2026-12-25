import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {useRoute} from '@react-navigation/native'

import {makeTopicLink} from '#/lib/routes/links'
import {topicKey} from '#/lib/strings/topics'
import {atoms as a, useTheme} from '#/alf'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'

export function PostTopic({
  value,
  trending = false,
}: {
  value: string
  trending?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const route = useRoute()
  const key = topicKey(value)
  const currentTopic =
    route.name === 'TopicFeed' && route.params && 'value' in route.params
      ? route.params.value
      : undefined
  const isCurrentTopic =
    typeof currentTopic === 'string' && topicKey(currentTopic) === key
  const nameStyle = [
    a.leading_tight,
    trending
      ? [a.font_semi_bold, t.atoms.text]
      : [a.font_medium, t.atoms.text_contrast_medium],
  ]
  const topicName = isCurrentTopic ? (
    <Text testID="postTopic" style={nameStyle}>
      {value}
    </Text>
  ) : (
    <InlineLinkText
      testID="postTopic"
      style={nameStyle}
      to={makeTopicLink(value)}
      label={
        trending ? l`View trending topic ${value}` : l`View topic ${value}`
      }
      disableMismatchWarning
      onPress={event => event.stopPropagation()}>
      {value}
    </InlineLinkText>
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
      {trending && (
        <TrendingIcon
          aria-hidden
          width={15}
          fill={t.palette.primary_500}
          style={a.flex_shrink_0}
        />
      )}
      <Text
        numberOfLines={1}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.leading_tight,
          t.atoms.text_contrast_medium,
        ]}>
        {trending ? (
          topicName
        ) : (
          <Trans
            context="Post topic"
            comment="Indicates the topic a post was posted in, as in 'in Photography'.">
            in {topicName}
          </Trans>
        )}
      </Text>
    </View>
  )
}
