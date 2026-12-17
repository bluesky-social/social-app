import {useState} from 'react'
import {View} from 'react-native'
import PagerView from 'react-native-pager-view'
import {Image} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {atoms as a} from '#/alf'
import {getGalleryImages} from '#/components/atmosphere/content'
import {BottomChrome} from '#/components/atmosphere/GalleryViewer/BottomChrome'
import {TopChrome} from '#/components/atmosphere/GalleryViewer/TopChrome'
import {type app} from '#/lexicons'

/*
 * Pager events bubble through the React tree, and the modal the viewer is
 * shown in keeps its place in that tree. Without this, paging photos would
 * also drive the pager of the screen the viewer was opened from, e.g.
 * switching Atmosphere tabs.
 */
function stopPagerEvent(e: {stopPropagation: () => void}) {
  e.stopPropagation()
}

/** The gallery's photos side by side, with chrome over the top. */
export function GalleryPage({
  gallery,
  onClose,
}: {
  gallery: app.bsky.embed.external.ViewGallery
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const images = getGalleryImages(gallery)
  const [photoIndex, setPhotoIndex] = useState(0)
  const total = images.length

  return (
    <View testID="galleryViewerActivePage" style={a.flex_1}>
      <PagerView
        testID="galleryViewerPhotos"
        initialPage={0}
        scrollEnabled={total > 1}
        overdrag={total > 1}
        onPageSelected={e => {
          e.stopPropagation()
          setPhotoIndex(e.nativeEvent.position)
        }}
        onPageScroll={stopPagerEvent}
        onPageScrollStateChanged={stopPagerEvent}
        style={a.flex_1}>
        {images.map((image, index) => {
          const position = index + 1
          return (
            <View
              key={`${index}:${image.fullsize}`}
              collapsable={false}
              style={a.flex_1}>
              <Image
                source={{uri: image.fullsize}}
                placeholder={{uri: image.thumbnail}}
                contentFit="contain"
                /*
                 * Unset, the thumbnail is drawn at its own fit while the
                 * full-size photo loads, so the photo fills the screen and
                 * then snaps to its real shape.
                 */
                placeholderContentFit="contain"
                accessible
                accessibilityLabel={
                  image.alt ||
                  l({
                    message: `Photo ${position} of ${total}`,
                    comment:
                      'Accessibility label for a photo in a gallery that has no description of its own.',
                  })
                }
                accessibilityHint=""
                accessibilityIgnoresInvertColors
                style={a.flex_1}
              />
            </View>
          )
        })}
      </PagerView>
      <TopChrome total={total} photoIndex={photoIndex} onClose={onClose} />
      <BottomChrome gallery={gallery} />
    </View>
  )
}
