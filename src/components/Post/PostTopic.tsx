import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'
import {useRoute} from '@react-navigation/native'

import {makeTopicLink} from '#/lib/routes/links'
import {topicKey} from '#/lib/strings/topics'
import {atoms as a, useTheme} from '#/alf'
import {ArrowCornerDownRight_Stroke2_Corner3_Rounded as ArrowCornerIcon} from '#/components/icons/Arrow'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'

export function PostTopic({value}: {value: string}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const route = useRoute()
  const currentTopic =
    route.name === 'TopicFeed' && route.params && 'topic' in route.params
      ? route.params.topic
      : undefined
  const isCurrentTopic =
    typeof currentTopic === 'string' &&
    topicKey(currentTopic) === topicKey(value)
  const textProps = {
    testID: 'postTopic',
    numberOfLines: 1,
    style: [
      a.flex_shrink,
      a.text_sm,
      a.font_medium,
      a.leading_tight,
      t.atoms.text_contrast_high,
    ],
  }
  return (
    <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
      <ArrowCornerIcon
        aria-hidden
        width={14}
        fill={t.atoms.text_contrast_medium.color}
        style={[a.flex_shrink_0, {transform: [{translateY: -2}]}]}
      />
      {isCurrentTopic ? (
        <Text {...textProps}>{value}</Text>
      ) : (
        <InlineLinkText
          {...textProps}
          to={makeTopicLink(value)}
          label={l`View topic ${value}`}
          disableMismatchWarning
          onPress={event => event.stopPropagation()}>
          {value}
        </InlineLinkText>
      )}
    </View>
  )
}
