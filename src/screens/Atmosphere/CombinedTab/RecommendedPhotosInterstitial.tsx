import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {
  PHOTO_CARD_WIDTH,
  PhotoGallery,
} from '#/screens/Atmosphere/components/FeaturedPhotos'
import {
  EXPLORE_PHOTOS_FEEDBACK,
  EXPLORE_SECTION_PADDING,
} from '#/screens/Atmosphere/const'
import {getAtmospherePhotos} from '#/screens/Atmosphere/data/exploreData'
import {useAtmosphereExploreQuery} from '#/screens/Atmosphere/data/useAtmosphereExploreQuery'
import {useExploreFeedback} from '#/screens/Atmosphere/feedback'
import {atoms as a} from '#/alf'
import {Image_Stroke2_Corner2_Rounded as PhotoIcon} from '#/components/icons/Image'
import * as Skeleton from '#/components/Skeleton'
import {InterstitialFrame, InterstitialHeader} from './Interstitial'

/**
 * Explore's recommended photos, with a skeleton while they load. Uses
 * Explore's query for now, so whichever tab loads first fills the other, and
 * sends feedback to Explore's photo recommendations.
 */
export function RecommendedPhotosInterstitial() {
  const {t: l} = useLingui()
  const {data, isPending} = useAtmosphereExploreQuery()
  const moderationOpts = useModerationOpts()
  const feedback = useExploreFeedback(
    EXPLORE_PHOTOS_FEEDBACK,
    data?.photos.recIdStr,
  )
  // Photos are moderated, so they can't show until moderation options load.
  const isLoading = isPending || !moderationOpts
  const photos = data ? getAtmospherePhotos(data, moderationOpts) : []

  if (!isLoading && !photos.length) return null

  return (
    <InterstitialFrame testID="combinedRecommendedPhotos">
      <View style={[a.gap_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
        <InterstitialHeader icon={PhotoIcon} title={l`Recommended photos`} />
        {isLoading ? (
          <RecommendedPhotosSkeleton />
        ) : (
          <PhotoGallery
            photos={photos}
            feedback={feedback}
            label={l`Recommended photos`}
          />
        )}
      </View>
    </InterstitialFrame>
  )
}

/** Lays out like the loaded carousel, so nothing jumps when it loads. */
function RecommendedPhotosSkeleton() {
  const {t: l} = useLingui()

  return (
    <View
      testID="combinedRecommendedPhotosSkeleton"
      accessibilityRole="progressbar"
      accessibilityLabel={l`Loading recommended photos`}
      accessibilityHint=""
      style={[a.flex_row, a.gap_sm, a.overflow_hidden]}>
      <PhotoCardSkeleton />
      <PhotoCardSkeleton />
    </View>
  )
}

function PhotoCardSkeleton() {
  return (
    <View style={[a.flex_shrink_0, a.gap_sm, {width: PHOTO_CARD_WIDTH}]}>
      <Skeleton.Block style={[a.w_full, a.aspect_square, a.rounded_md]} />
      {/*
       * Two title lines: with several photos, one title usually wraps, and
       * the carousel takes its tallest card's height.
       */}
      <View>
        <Skeleton.Text style={[a.text_sm, a.w_full]} />
        <Skeleton.Text style={[a.text_sm, {width: 120}]} />
      </View>
      <Skeleton.Row style={[a.align_center, a.gap_xs]}>
        <Skeleton.Circle size={16} />
        <Skeleton.Text style={[a.text_xs, {width: 96}]} />
      </Skeleton.Row>
    </View>
  )
}
