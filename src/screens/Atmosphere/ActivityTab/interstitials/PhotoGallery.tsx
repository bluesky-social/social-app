import {View} from 'react-native'

import {
  type AtmosphereFeedbackForContent,
  AtmosphereFeedbackProvider,
} from '#/screens/Atmosphere/feedback'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {AtmosphereContentItem} from '#/screens/Atmosphere/metrics/context'
import {atoms as a} from '#/alf'
import * as Gallery from '#/components/Gallery'
import {type app} from '#/lexicons'
import {PhotoCard} from './PhotoCard'

/** Each photo card's width in a carousel. */
export const PHOTO_CARD_WIDTH = 225

/** A carousel of photo cards, reported as the photos section. */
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
          {focusProps => (
            <View style={[a.flex_grow]}>
              <AtmosphereContentItem
                item={getContentMetricContextProps('gallery', photo, {
                  section: 'photos',
                  position: index,
                })}>
                <View style={[a.flex_grow, {width: PHOTO_CARD_WIDTH}]}>
                  <AtmosphereFeedbackProvider
                    value={feedback?.({type: 'gallery', view: photo})}>
                    <PhotoCard photo={photo} focusProps={focusProps} />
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
