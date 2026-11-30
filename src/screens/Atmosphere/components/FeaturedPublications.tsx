import {type StyleProp, View, type ViewStyle} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {EXPLORE_SECTION_PADDING} from '#/screens/Atmosphere/const'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useLogContentPress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a} from '#/alf'
import {PublicationCard} from '#/components/atmosphere/SiteStandard/Publication'
import {type ItemFocusProps} from '#/components/Gallery'
import {type app} from '#/lexicons'
import {ExploreSectionHeader} from './ExploreSectionHeader'

export function FeaturedPublications({
  publications,
}: {
  publications: app.bsky.embed.external.ViewArticlePublication[]
}) {
  const {t: l} = useLingui()

  if (!publications.length) return null

  return (
    <View style={[a.gap_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
      <ExploreSectionHeader title={l`Featured publications`} />
      {publications.map((publication, index) => (
        <FeaturedPublication
          key={publication.uri}
          publication={publication}
          position={index}
        />
      ))}
    </View>
  )
}

/** A publication card, reported as Explore's publications section. */
export function FeaturedPublication({
  publication,
  position,
  galleryFocus,
  style,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  position: number
  galleryFocus?: ItemFocusProps
  style?: StyleProp<ViewStyle>
}) {
  return (
    <AtmosphereContentItem
      item={getContentMetricContextProps('publication', publication, {
        section: 'publications',
        position,
      })}>
      <Card
        publication={publication}
        galleryFocus={galleryFocus}
        style={style}
      />
    </AtmosphereContentItem>
  )
}

function Card({
  publication,
  galleryFocus,
  style,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  galleryFocus?: ItemFocusProps
  style?: StyleProp<ViewStyle>
}) {
  const logPress = useLogContentPress()
  return (
    <PublicationCard
      view={publication}
      onPressCallback={source => logPress('external', source)}
      galleryFocus={galleryFocus}
      style={style}
    />
  )
}
