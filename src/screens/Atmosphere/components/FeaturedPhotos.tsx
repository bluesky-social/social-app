import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {EXPLORE_SECTION_PADDING} from '#/screens/Atmosphere/const'
import {
  type AtmosphereFeedbackForContent,
  AtmosphereFeedbackProvider,
} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {AtmosphereContentItem} from '#/screens/Atmosphere/metrics/context'
import {atoms as a} from '#/alf'
import * as Gallery from '#/components/Gallery'
import {type app} from '#/lexicons'
import {ExploreSectionHeader} from './ExploreSectionHeader'
import {PhotoCard} from './PhotoCard'

/** Each photo card's width in a carousel. */
export const PHOTO_CARD_WIDTH = 225

export function FeaturedPhotos({
  photos,
  feedback,
}: {
  photos: app.bsky.embed.external.ViewGallery[]
  feedback?: AtmosphereFeedbackForContent
}) {
  const {t: l} = useLingui()

  if (!photos.length) return null

  return (
    <View
      style={[a.gap_md, a.pb_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
      <ExploreSectionHeader title={l`Featured photos`} />
      <PhotoGallery
        photos={photos}
        feedback={feedback}
        label={l`Featured photos`}
      />
    </View>
  )
}

/** A carousel of photo cards, reported as Explore's photos section. */
export function PhotoGallery({
  photos,
  feedback,
  label,
}: {
  photos: app.bsky.embed.external.ViewGallery[]
  feedback?: AtmosphereFeedbackForContent
  label: string
}) {
  return (
    <Gallery.Root stretch label={label} testID="atmospherePhotosGallery">
      {photos.map((photo, index) => (
        <Gallery.Item key={photo.uri} label={photo.title}>
          {galleryFocus => (
            <View style={[a.flex_grow]}>
              <AtmosphereContentItem
                item={getContentMetricContextProps('gallery', photo, {
                  section: 'photos',
                  position: index,
                })}>
                <View style={[a.flex_grow, {width: PHOTO_CARD_WIDTH}]}>
                  <AtmosphereFeedbackProvider
                    value={feedback?.({type: 'gallery', view: photo})}>
                    <PhotoCard photo={photo} galleryFocus={galleryFocus} />
                  </AtmosphereFeedbackProvider>
                </View>
              </AtmosphereContentItem>
            </View>
          )}
        </Gallery.Item>
      ))}
    </Gallery.Root>
  )
}
