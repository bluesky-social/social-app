import {useEffect, useRef} from 'react'
import {View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeHandle} from '#/lib/strings/handles'
import {getContentMetricContextProps} from '#/screens/Atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  useAtmosphereIsActive,
  useAtmosphereMetricContext,
  useLogContentPress,
  useLogProfilePress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import * as Gallery from '#/components/Gallery'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type Livestream} from './useActivityFeedQuery'

/** Fits one item with the next peeking in on phones. */
const ITEM_WIDTH = 320
const THUMBNAIL_WIDTH = 96
/** Livestreams are `place.stream.livestream` records, so always Streamplace. */
const STREAMPLACE = getAtmosphereProvider('stream.place')!
const STREAMPLACE_GO_LIVE_URL = 'https://stream.place/live'

/**
 * Streams live now, above the feed, in a carousel that ends with a "That's
 * all" card.
 */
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
                      divider,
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
            <Gallery.Item key="end" label={l`That’s all for now`}>
              <View style={[a.flex_1, a.justify_center, a.pl_md]}>
                <LiveNowEnd />
              </View>
            </Gallery.Item>
          </Gallery.Root>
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
    ax.metric('atmosphere:liveNow:seen', {...context, streamCount})
  }, [ax, context, isActive, streamCount])
}

function LiveNowItem({
  livestream: {view},
  position,
  focusProps,
}: {
  livestream: Livestream
  /** 0-based, in the row. */
  position: number
  focusProps?: Gallery.ItemFocusProps
}) {
  return (
    <AtmosphereContentItem
      item={getContentMetricContextProps('livestream', view, {
        position,
        section: 'liveNow',
      })}>
      <LiveNowItemInner view={view} focusProps={focusProps} />
    </AtmosphereContentItem>
  )
}

function LiveNowItemInner({
  view,
  focusProps,
}: {
  view: Livestream['view']
  focusProps?: Gallery.ItemFocusProps
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const logProfilePress = useLogProfilePress('liveNowRow')
  const logPress = useLogContentPress()
  const author = getAssociatedProfile(view.associatedProfiles)
  const title = view.title.trim()

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md, {maxWidth: 340}]}>
      <Link
        to={view.uri}
        label={l`Open livestream: ${title}, live`}
        accessibilityHint=""
        onPress={() => logPress('external')}
        ref={focusProps?.focusRef}
        tabIndex={focusProps?.tabIndex}
        onFocus={focusProps?.onFocus}
        style={[
          a.overflow_hidden,
          a.rounded_md,
          t.atoms.bg_contrast_25,
          {width: THUMBNAIL_WIDTH, aspectRatio: 3 / 2},
        ]}>
        {!!view.image && (
          <Image
            source={{uri: view.image}}
            contentFit="cover"
            accessible={false}
            style={[a.absolute, a.inset_0]}
          />
        )}
        <LiveBadge />
      </Link>
      <View style={[a.flex_1, a.gap_xs]}>
        <InlineLinkText
          to={view.uri}
          label={l`Open livestream: ${title}, live`}
          onPress={() => logPress('external')}
          disableMismatchWarning
          emoji
          numberOfLines={2}
          style={[a.text_md, a.font_bold, a.leading_snug, t.atoms.text]}>
          {title}
        </InlineLinkText>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          {author && (
            <InlineLinkText
              to={makeProfileLink(author)}
              label={sanitizeHandle(author.handle, '@')}
              onPress={() => logProfilePress(author.did)}
              numberOfLines={1}
              style={[
                a.flex_shrink,
                a.text_xs,
                a.leading_snug,
                t.atoms.text_contrast_medium,
              ]}>
              {sanitizeHandle(author.handle, '@')}
            </InlineLinkText>
          )}
          {/* The handle gives way first, so the app name always shows. */}
          <Text
            numberOfLines={1}
            style={[
              a.flex_shrink_0,
              a.text_xs,
              a.leading_snug,
              t.atoms.text_contrast_medium,
            ]}>
            <Trans comment='The app a livestream is on, e.g. "on Streamplace". The app name includes its icon.'>
              on{' '}
              <AppName app={STREAMPLACE} size="xs">
                {STREAMPLACE.name}
              </AppName>
            </Trans>
          </Text>
        </View>
      </View>
    </View>
  )
}

/** Closes the row, inviting people to stream themselves. */
function LiveNowEnd() {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const context = useAtmosphereMetricContext()

  return (
    <View style={[a.flex_row, a.align_center, a.gap_md]}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[
          a.align_center,
          a.justify_center,
          a.rounded_md,
          a.border,
          t.atoms.border_contrast_medium,
          {
            width: 64,
            aspectRatio: 1,
            borderStyle: 'dashed',
            borderWidth: 1,
          },
        ]}>
        <PlusIcon size="md" fill={t.palette.primary_500} />
      </View>
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text
          style={[
            a.text_sm,
            a.font_semi_bold,
            a.leading_snug,
            t.atoms.text_contrast_medium,
          ]}>
          <Trans comment="Shown after the last livestream in a row of streams that are live now">
            That’s all for now!
          </Trans>
        </Text>
        <InlineLinkText
          to={STREAMPLACE_GO_LIVE_URL}
          label={l`Go live on Streamplace`}
          onPress={() => {
            if (context) ax.metric('atmosphere:liveNow:goLivePressed', context)
          }}
          disableMismatchWarning
          disableUnderline
          style={[a.text_sm, a.leading_snug]}>
          <Trans comment='Link to start a livestream, e.g. "Go live on Streamplace". The app name includes its icon.'>
            Go live on <AppName app={STREAMPLACE}>{STREAMPLACE.name}</AppName>
          </Trans>{' '}
          →
        </InlineLinkText>
      </View>
    </View>
  )
}

function LiveBadge() {
  const t = useTheme()
  return (
    <View
      pointerEvents="none"
      style={[
        a.absolute,
        a.flex_row,
        a.align_center,
        a.gap_xs,
        a.px_xs,
        a.py_2xs,
        {
          top: 6,
          left: 6,
          paddingRight: 6,
          borderRadius: 5,
          backgroundColor: t.palette.negative_500,
        },
      ]}>
      <View
        style={[
          a.rounded_full,
          {width: 5, height: 5, backgroundColor: 'white'},
        ]}
      />
      <Text
        style={[
          a.text_xs,
          a.font_semi_bold,
          {color: 'white', textTransform: 'uppercase'},
        ]}>
        <Trans comment="Badge on a livestream thumbnail while it is streaming. Keep it very short.">
          Live
        </Trans>
      </Text>
    </View>
  )
}
