import {type StyleProp, type ViewStyle} from 'react-native'

import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentPress,
} from '#/screens/Atmosphere/metrics/context'
import {PublicationCard} from '#/components/atmosphere/StandardSite/PublicationCard'
import {type ItemFocusProps} from '#/components/Gallery'
import {type app} from '#/lexicons'

/** A publication card, reported as the publications section. */
export function FeaturedPublication({
  publication,
  position,
  focusProps,
  style,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  position: number
  focusProps?: ItemFocusProps
  style?: StyleProp<ViewStyle>
}) {
  return (
    <AtmosphereContentItem
      item={getContentMetricContextProps('publication', publication, {
        section: 'publications',
        position,
      })}>
      <Card publication={publication} focusProps={focusProps} style={style} />
    </AtmosphereContentItem>
  )
}

function Card({
  publication,
  focusProps,
  style,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  focusProps?: ItemFocusProps
  style?: StyleProp<ViewStyle>
}) {
  const logPress = useLogContentPress()
  return (
    <PublicationCard
      view={publication}
      onPressCallback={source => logPress('external', source)}
      focusProps={focusProps}
      style={style}
    />
  )
}
