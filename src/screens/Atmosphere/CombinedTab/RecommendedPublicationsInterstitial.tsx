import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {FeaturedPublication} from '#/screens/Atmosphere/components/FeaturedPublications'
import {EXPLORE_SECTION_PADDING} from '#/screens/Atmosphere/const'
import {getAtmospherePublications} from '#/screens/Atmosphere/data/exploreData'
import {useAtmosphereExploreQuery} from '#/screens/Atmosphere/data/useAtmosphereExploreQuery'
import {atoms as a, useTheme} from '#/alf'
import * as Gallery from '#/components/Gallery'
import {Newspaper_Stroke2_Corner2_Rounded as PublicationIcon} from '#/components/icons/Newspaper'
import * as Skeleton from '#/components/Skeleton'
import {InterstitialFrame, InterstitialHeader} from './Interstitial'

const CARD_WIDTH = 320

/**
 * Explore's publications, with a skeleton while they load. Uses Explore's
 * query for now, so whichever tab loads first fills the other.
 */
export function RecommendedPublicationsInterstitial() {
  const {t: l} = useLingui()
  const {data, isPending} = useAtmosphereExploreQuery()
  const moderationOpts = useModerationOpts()
  // Publications are moderated, so they can't show until moderation options load.
  const isLoading = isPending || !moderationOpts
  const publications = data
    ? getAtmospherePublications(data, moderationOpts)
    : []

  if (!isLoading && !publications.length) return null

  return (
    <InterstitialFrame testID="combinedRecommendedPublications">
      <View style={[a.gap_md, {paddingHorizontal: EXPLORE_SECTION_PADDING}]}>
        <InterstitialHeader
          icon={PublicationIcon}
          title={l`Recommended publications`}
        />
        {isLoading ? (
          <RecommendedPublicationsSkeleton />
        ) : (
          <Gallery.Root
            stretch
            label={l`Recommended publications`}
            testID="combinedPublicationsGallery">
            {publications.map((publication, index) => (
              <Gallery.Item key={publication.uri} label={publication.title}>
                {galleryFocus => (
                  <View style={[a.flex_grow, {width: CARD_WIDTH}]}>
                    <FeaturedPublication
                      publication={publication}
                      position={index}
                      galleryFocus={galleryFocus}
                      style={a.flex_grow}
                    />
                  </View>
                )}
              </Gallery.Item>
            ))}
          </Gallery.Root>
        )}
      </View>
    </InterstitialFrame>
  )
}

/** Lays out like the loaded carousel, so nothing jumps when it loads. */
function RecommendedPublicationsSkeleton() {
  const {t: l} = useLingui()

  return (
    <View
      testID="combinedRecommendedPublicationsSkeleton"
      accessibilityRole="progressbar"
      accessibilityLabel={l`Loading recommended publications`}
      accessibilityHint=""
      style={[a.flex_row, a.gap_sm, a.overflow_hidden]}>
      <PublicationCardSkeleton />
      <PublicationCardSkeleton />
    </View>
  )
}

function PublicationCardSkeleton() {
  const t = useTheme()

  return (
    <View
      style={[
        a.flex_shrink_0,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        {width: CARD_WIDTH},
      ]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_md,
          a.p_md,
          t.atoms.bg_contrast_25,
        ]}>
        <Skeleton.Block style={[a.rounded_sm, {width: 48, height: 48}]} />
        {/*
         * Two title lines: in a card this narrow, one title usually wraps,
         * and the carousel takes its tallest card's height.
         */}
        <Skeleton.Col style={[a.gap_2xs]}>
          <View>
            <Skeleton.Text style={[a.text_lg, a.leading_tight, a.w_full]} />
            <Skeleton.Text style={[a.text_lg, a.leading_tight, {width: 100}]} />
          </View>
          <Skeleton.Text style={[a.text_sm, {width: 120}]} />
        </Skeleton.Col>
      </View>
      <View style={[a.gap_sm, a.px_md, a.pt_md]}>
        <View>
          <Skeleton.Text style={[a.text_sm, a.w_full]} />
          <Skeleton.Text style={[a.text_sm, a.w_full]} />
          <Skeleton.Text style={[a.text_sm, {width: 180}]} />
        </View>
        <Skeleton.Row style={[a.align_center, a.gap_xs]}>
          <Skeleton.Circle size={20} />
          <Skeleton.Text style={[a.text_sm, {width: 120}]} />
        </Skeleton.Row>
      </View>
      <View style={[a.px_md, a.pt_md, a.pb_md]}>
        <Skeleton.Block style={[a.rounded_full, {width: 110, height: 33}]} />
      </View>
    </View>
  )
}
