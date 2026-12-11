import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {CHIP_PADDING_Y} from '#/components/atmosphere/ActionChips'
import {IMAGE_ASPECT_RATIO as ARTICLE_IMAGE_ASPECT_RATIO} from '#/components/atmosphere/StandardSite/DocumentCover'
import * as Skeleton from '#/components/Skeleton'

/** A small icon and the action chips' padding. */
const CHIP_HEIGHT = 16 + CHIP_PADDING_Y * 2

/** A gallery card's photo, as `PhotoCard` sizes it. */
const GALLERY_IMAGE_STYLE = {aspectRatio: 9 / 10, minHeight: 360}

/**
 * The Activity feed while its first page loads: rows shaped like the cards
 * that replace them, with the same padding as `ActivityRow`, so the feed
 * doesn't jump when they arrive.
 */
export function ActivityFeedSkeleton() {
  return (
    <View testID="activityFeedLoading">
      <SkeletonRow first>
        <ArticleSkeleton />
      </SkeletonRow>
      <SkeletonRow>
        <Skeleton.Block style={[a.w_full, a.rounded_lg, GALLERY_IMAGE_STYLE]} />
      </SkeletonRow>
      <SkeletonRow>
        <ArticleSkeleton />
      </SkeletonRow>
    </View>
  )
}

function SkeletonRow({
  first = false,
  children,
}: {
  first?: boolean
  children: React.ReactNode
}) {
  return (
    <View style={[a.gap_md, a.px_lg, a.py_md, first && a.pt_2xl]}>
      <View style={[a.flex_row, a.align_center, a.gap_md]}>
        <Skeleton.Circle size={32} />
        <Skeleton.Col>
          <Skeleton.Text style={[a.text_sm, {width: 200}]} />
          <Skeleton.Text style={[a.text_sm, {width: 120}]} />
        </Skeleton.Col>
      </View>
      {children}
    </View>
  )
}

/** An article card with an image, the most common card. */
function ArticleSkeleton() {
  const t = useTheme()
  return (
    <View
      style={[
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg_contrast_25,
        t.atoms.border_contrast_low,
      ]}>
      <Skeleton.Block
        style={[
          a.w_full,
          {borderRadius: 0, aspectRatio: ARTICLE_IMAGE_ASPECT_RATIO},
        ]}
      />
      {/* The card body's spacing, under an activity header (no byline). */}
      <View style={[a.gap_sm, a.px_lg, {paddingTop: 12, paddingBottom: 20}]}>
        <Skeleton.Col>
          <Skeleton.Text style={[a.text_xl, a.leading_tight, a.w_full]} />
          <Skeleton.Text style={[a.text_xl, a.leading_tight, {width: 180}]} />
        </Skeleton.Col>
        <Skeleton.Text style={[a.text_sm, a.w_full]} />
        {/* The app label on the left, the action chips on the right. */}
        <Skeleton.Row style={[a.align_center, a.gap_sm, {marginTop: 8}]}>
          <Skeleton.Text style={[a.text_sm, {width: 60}]} />
          <View style={[a.flex_1]} />
          <Skeleton.Pill size={CHIP_HEIGHT} />
          <Skeleton.Pill size={CHIP_HEIGHT} />
        </Skeleton.Row>
      </View>
    </View>
  )
}
