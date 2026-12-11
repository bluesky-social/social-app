import {View} from 'react-native'

import {EDGE_HEADER_STYLE} from '#/screens/Atmosphere/activity/components/ActivityRow'
import {atoms as a, useTheme} from '#/alf'
import {CHIP_PADDING_Y} from '#/components/atmosphere/ActionChips'
import {IMAGE_ASPECT_RATIO as ARTICLE_IMAGE_ASPECT_RATIO} from '#/components/atmosphere/StandardSite/DocumentCover'
import * as Layout from '#/components/Layout'
import * as Skeleton from '#/components/Skeleton'

/** A small icon and the action chips' padding. */
const CHIP_HEIGHT = 16 + CHIP_PADDING_Y * 2

/** A gallery card's photo, as `PhotoCard` sizes it. */
const GALLERY_IMAGE_STYLE = {aspectRatio: 9 / 10, minHeight: 360}

/**
 * The Activity feed while its first page loads: rows shaped like the cards
 * that replace them, in the same column and with the same padding as
 * `ActivityRow` in either card layout, so the feed doesn't jump when they
 * arrive.
 */
export function ActivityFeedSkeleton({
  edgeToEdge = false,
}: {
  /** Full-width, square cards under their headers, as in the edge layout. */
  edgeToEdge?: boolean
}) {
  const t = useTheme()
  return (
    <Layout.Center testID="activityFeedLoading">
      <SkeletonRow first edgeToEdge={edgeToEdge}>
        <ArticleSkeleton edgeToEdge={edgeToEdge} />
      </SkeletonRow>
      <SkeletonRow edgeToEdge={edgeToEdge}>
        <Skeleton.Block
          style={[
            a.w_full,
            edgeToEdge ? {borderRadius: 0} : a.rounded_lg,
            GALLERY_IMAGE_STYLE,
            // Under the photo, a gallery's body shows as the card's color.
            t.atoms.bg_contrast_25,
          ]}
        />
      </SkeletonRow>
      <SkeletonRow edgeToEdge={edgeToEdge}>
        <ArticleSkeleton edgeToEdge={edgeToEdge} />
      </SkeletonRow>
    </Layout.Center>
  )
}

function SkeletonRow({
  first = false,
  edgeToEdge,
  children,
}: {
  first?: boolean
  edgeToEdge: boolean
  children: React.ReactNode
}) {
  const t = useTheme()
  const header = (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      <Skeleton.Circle size={32} />
      <Skeleton.Col>
        <Skeleton.Text style={[a.text_sm, {width: 200}]} />
        <Skeleton.Text style={[a.text_sm, {width: 120}]} />
      </Skeleton.Col>
    </View>
  )
  if (edgeToEdge) {
    return (
      <View style={[a.border_b, t.atoms.border_contrast_low]}>
        <View style={EDGE_HEADER_STYLE}>{header}</View>
        {children}
      </View>
    )
  }
  return (
    <View
      style={[
        a.gap_md,
        a.px_lg,
        a.py_md,
        first && a.pt_2xl,
        a.border_b,
        t.atoms.border_contrast_low,
      ]}>
      {header}
      {children}
    </View>
  )
}

/** An article card with an image, the most common card. */
function ArticleSkeleton({edgeToEdge}: {edgeToEdge: boolean}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.w_full,
        a.overflow_hidden,
        !edgeToEdge && [a.rounded_lg, a.border],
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
      <View
        style={[
          a.gap_sm,
          a.px_lg,
          edgeToEdge
            ? {gap: 6, paddingTop: 10, paddingBottom: 12}
            : {paddingTop: 12, paddingBottom: 20},
        ]}>
        <Skeleton.Col>
          <Skeleton.Text style={[a.text_xl, a.leading_tight, a.w_full]} />
          <Skeleton.Text style={[a.text_xl, a.leading_tight, {width: 180}]} />
        </Skeleton.Col>
        <Skeleton.Text style={[a.text_sm, a.w_full]} />
        {/* The app label on the left, the action chips on the right. */}
        <Skeleton.Row
          style={[a.align_center, a.gap_sm, {marginTop: edgeToEdge ? 4 : 8}]}>
          <Skeleton.Text style={[a.text_sm, {width: 60}]} />
          <View style={[a.flex_1]} />
          <Skeleton.Pill size={CHIP_HEIGHT} />
          <Skeleton.Pill size={CHIP_HEIGHT} />
        </Skeleton.Row>
      </View>
    </View>
  )
}
