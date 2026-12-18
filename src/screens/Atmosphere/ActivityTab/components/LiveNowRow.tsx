import {useEffect, useRef} from 'react'
import {View} from 'react-native'
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated'
import {Image} from 'expo-image'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {type Livestream} from '#/screens/Atmosphere/ActivityTab/data/useActivityFeedQuery'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {getContentMetricContextProps} from '#/components/atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useAtmosphereIsActive,
  useAtmosphereMetricContext,
  useLogContentPress,
  useLogProfilePress,
} from '#/components/atmosphere/metrics/context'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import * as Gallery from '#/components/Gallery'
import {InlineLinkText, Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'

/** Fits one item with the next peeking in on phones. */
const ITEM_WIDTH = 340
const THUMBNAIL_WIDTH = 130
/** Livestreams are `place.stream.livestream` records, so always Streamplace. */
const STREAMPLACE = getAtmosphereProvider('stream.place')!
/** Streams live now, above the feed. Multiple streams form a carousel. */
export function LiveNowRow({livestreams}: {livestreams: Livestream[]}) {
  const {t: l} = useLingui()
  const t = useTheme()
  useLogLiveNowSeen(livestreams.length)

  if (!livestreams.length) return null

  const divider = [a.pr_md, a.border_r, t.atoms.border_contrast_low]

  return (
    <View
      testID="activityFeedLiveNowRow"
      style={[a.border_b, t.atoms.border_contrast_low, t.atoms.bg_contrast_25]}>
      <Gallery.Bleed>
        <View style={[a.px_lg, a.py_lg]}>
          {livestreams.length === 1 ? (
            <LiveNowItem livestream={livestreams[0]} position={0} single />
          ) : (
            <Gallery.Root stretch label={l`Live now`}>
              {livestreams.map((livestream, index) => (
                <Gallery.Item
                  key={livestream.view.uri}
                  label={livestream.view.title}>
                  {focusProps => (
                    <View
                      style={[
                        a.justify_center,
                        {width: ITEM_WIDTH},
                        index > 0 && a.pl_md,
                        index < livestreams.length - 1 && divider,
                      ]}>
                      <LiveNowItem
                        livestream={livestream}
                        position={index}
                        focusProps={focusProps}
                      />
                    </View>
                  )}
                </Gallery.Item>
              ))}
            </Gallery.Root>
          )}
        </View>
      </Gallery.Bleed>
    </View>
  )
}

/**
 * Logs the row once per mount, the first time it shows streams while the tab
 * is in view. It sits at the top of the feed, so showing it counts as seen.
 */
function useLogLiveNowSeen(streamCount: number) {
  const ax = useAnalytics()
  const context = useAtmosphereMetricContext()
  const isActive = useAtmosphereIsActive()
  const logged = useRef(false)
  useEffect(() => {
    if (logged.current || !context || !isActive || !streamCount) return
    logged.current = true
    ax.metric('atmosphere:interstitial:liveNow:seen', {...context, streamCount})
  }, [ax, context, isActive, streamCount])
}

function LiveNowItem({
  livestream: {view},
  position,
  single = false,
  focusProps,
}: {
  livestream: Livestream
  /** 0-based, in the row. */
  position: number
  single?: boolean
  focusProps?: Gallery.ItemFocusProps
}) {
  return (
    <AtmosphereContentItem
      item={getContentMetricContextProps('livestream', view, {
        position,
        interstitial: 'liveNow',
      })}>
      <LiveNowItemInner view={view} single={single} focusProps={focusProps} />
    </AtmosphereContentItem>
  )
}

function LiveNowItemInner({
  view,
  single,
  focusProps,
}: {
  view: Livestream['view']
  single: boolean
  focusProps?: Gallery.ItemFocusProps
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const logProfilePress = useLogProfilePress('liveNowRow')
  const logPress = useLogContentPress()
  const author = getAssociatedProfile(view.associatedProfiles)
  const moderationOpts = useModerationOpts()
  const profileModeration =
    author && moderationOpts
      ? moderateProfile(author, moderationOpts)
      : undefined
  const handle = author && sanitizeHandle(author.handle, '@')
  const displayName =
    author &&
    sanitizeDisplayName(
      author.displayName ?? '',
      profileModeration?.ui('displayName'),
    )
  const title = view.title.trim()
  const thumbnailWidth = single ? 150 : THUMBNAIL_WIDTH
  const cursorStyle = Gallery.useItemCursorStyle()

  return (
    <View
      testID="activityFeedLiveNowItem"
      style={[a.flex_row, a.align_center, a.gap_md]}>
      <Link
        testID="activityFeedLiveNowThumbnail"
        to={view.uri}
        label={l`Open livestream: ${title}, live on Streamplace`}
        accessibilityHint=""
        onPress={() => logPress()}
        ref={focusProps?.focusRef}
        tabIndex={focusProps?.tabIndex}
        onFocus={focusProps?.onFocus}
        style={[
          a.overflow_hidden,
          a.rounded_md,
          t.atoms.bg_contrast_25,
          {width: thumbnailWidth, aspectRatio: 16 / 9},
          cursorStyle,
        ]}>
        {!!view.image && (
          <Image
            source={{uri: view.image}}
            contentFit="cover"
            accessible={false}
            style={[a.absolute, a.inset_0]}
          />
        )}
        <MediaInsetBorder />
        <LiveBadge thumbnailWidth={thumbnailWidth} single={single} />
      </Link>
      <View style={[a.flex_1, a.gap_xs]}>
        <InlineLinkText
          to={view.uri}
          label={l`Open livestream: ${title}, live on Streamplace`}
          onPress={() => logPress()}
          disableMismatchWarning
          emoji
          numberOfLines={2}
          style={[
            single ? a.text_lg : a.text_md,
            a.font_bold,
            a.leading_snug,
            t.atoms.text,
          ]}>
          {title}
        </InlineLinkText>
        {author && handle && (
          <ProfileHoverCard did={author.did}>
            <Link
              testID="activityFeedLiveNowAuthor"
              to={makeProfileLink(author)}
              label={l`View profile of ${handle}`}
              onPress={() => logProfilePress(author.did)}
              style={[a.flex_row, a.align_center, a.gap_xs]}>
              <View style={a.flex_shrink_0}>
                <UserAvatar
                  type="user"
                  size={18}
                  avatar={author.avatar}
                  moderation={profileModeration?.ui('avatar')}
                />
              </View>
              {!!displayName && (
                <Text
                  emoji
                  numberOfLines={1}
                  style={[
                    a.flex_shrink,
                    a.text_xs,
                    a.font_semi_bold,
                    a.leading_snug,
                    t.atoms.text,
                  ]}>
                  {displayName}
                </Text>
              )}
              <Text
                numberOfLines={1}
                style={[
                  a.flex_1,
                  a.text_xs,
                  a.leading_snug,
                  t.atoms.text_contrast_medium,
                ]}>
                {handle}
              </Text>
            </Link>
          </ProfileHoverCard>
        )}
      </View>
    </View>
  )
}

function LiveBadge({
  thumbnailWidth,
  single,
}: {
  thumbnailWidth: number
  single: boolean
}) {
  const t = useTheme()
  const reducedMotion = useReducedMotion()
  const opacity = useSharedValue(1)
  const dotStyle = useAnimatedStyle(() => ({opacity: opacity.get()}))

  useEffect(() => {
    if (reducedMotion) {
      opacity.set(1)
      return
    }
    opacity.set(withRepeat(withTiming(0.35, {duration: 800}), -1, true))
    return () => cancelAnimation(opacity)
  }, [opacity, reducedMotion])

  return (
    <View
      testID="activityFeedLiveNowBadge"
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        a.absolute,
        a.flex_row,
        a.overflow_hidden,
        a.rounded_xs,
        {
          top: 4,
          left: 4,
          maxWidth: thumbnailWidth - 8,
          borderTopLeftRadius: 10,
          borderBottomLeftRadius: 10,
          backgroundColor: 'rgba(0, 0, 0, 0.8)',
        },
      ]}>
      <View
        testID="activityFeedLiveNowStatus"
        style={[
          a.flex_row,
          a.flex_shrink_0,
          a.align_center,
          a.justify_center,
          a.gap_2xs,
          single ? [a.px_xs, a.py_2xs] : {width: 20, height: 20},
          {backgroundColor: t.palette.negative_500},
        ]}>
        <Animated.View
          testID="activityFeedLiveNowDot"
          style={[
            a.rounded_full,
            {width: 5, height: 5, backgroundColor: 'white'},
            dotStyle,
          ]}
        />
        {single && (
          <Text
            allowFontScaling={false}
            style={[
              a.text_xs,
              a.font_semi_bold,
              {color: 'white', textTransform: 'uppercase'},
            ]}>
            <Trans comment="Badge on a livestream thumbnail while it is streaming. Keep it very short.">
              Live
            </Trans>
          </Text>
        )}
      </View>
      <Text
        allowFontScaling={false}
        numberOfLines={1}
        style={[a.flex_shrink, a.px_xs, a.py_2xs, a.text_xs]}>
        <AppName
          app={STREAMPLACE}
          color="white"
          size="xs"
          allowFontScaling={false}>
          {STREAMPLACE.name}
        </AppName>
      </Text>
    </View>
  )
}
