import {useEffect, useState} from 'react'
import {BackHandler, View} from 'react-native'
import PagerView from 'react-native-pager-view'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {StatusBar} from 'expo-status-bar'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {formatTimeAgo} from '#/lib/hooks/useTimeAgo'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {TimeElapsed} from '#/view/com/util/TimeElapsed'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, ThemeProvider, tokens, useTheme, utils} from '#/alf'
import {setSystemUITheme} from '#/alf/util/systemUI'
import {AppName} from '#/components/atmosphere/AppName'
import {
  getAssociatedProfile,
  getGalleryImages,
} from '#/components/atmosphere/content'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {
  type AtmosphereProvider,
  getAtmosphereProvider,
} from '#/components/atmosphere/providers'
import {ButtonText} from '#/components/Button'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/TimesLarge'
import {CircleChromeButton} from '#/components/Lightbox/chrome/CircleChromeButton'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** How many galleries either side of the current one keep their photos. */
const RENDER_WINDOW = 1
/** The vertical pager indicator's track length. */
const INDICATOR_LENGTH = 48
const INDICATOR_WIDTH = 3

/**
 * A full-screen takeover for a feed's galleries. Swiping sideways pages
 * through the current gallery's photos; swiping up and down moves between
 * `galleries`, in order, starting from `initialUri`. Galleries without photos
 * are skipped.
 */
export function GalleryViewer({
  galleries,
  initialUri,
  onClose,
}: {
  galleries: app.bsky.embed.external.ViewGallery[]
  initialUri: string
  onClose: () => void
}) {
  const appTheme = useTheme()
  const viewable = galleries.filter(
    gallery => getGalleryImages(gallery).length > 0,
  )
  const [initialIndex] = useState(() =>
    Math.max(
      0,
      viewable.findIndex(gallery => gallery.uri === initialUri),
    ),
  )
  const [activeIndex, setActiveIndex] = useState(initialIndex)

  useEffect(() => {
    // Added after the shell's listener, so it runs first.
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onClose()
        return true
      },
    )
    return () => subscription.remove()
  }, [onClose])

  useEffect(() => {
    setSystemUITheme('lightbox', appTheme)
    return () => setSystemUITheme('theme', appTheme)
  }, [appTheme])

  if (!viewable.length) return null

  return (
    <ThemeProvider theme="dark">
      <GalleryViewerFrame>
        <StatusBar animated style="light" />
        <PagerView
          testID="galleryViewerPager"
          orientation="vertical"
          initialPage={initialIndex}
          scrollEnabled={viewable.length > 1}
          overdrag={viewable.length > 1}
          onPageSelected={e => {
            e.stopPropagation()
            setActiveIndex(e.nativeEvent.position)
          }}
          onPageScroll={stopPagerEvent}
          onPageScrollStateChanged={stopPagerEvent}
          style={a.flex_1}>
          {viewable.map((gallery, index) => (
            <View
              key={`${index}:${gallery.uri}`}
              collapsable={false}
              style={a.flex_1}>
              {Math.abs(index - activeIndex) <= RENDER_WINDOW && (
                <GalleryPage
                  gallery={gallery}
                  isActive={index === activeIndex}
                  onClose={onClose}
                />
              )}
            </View>
          ))}
        </PagerView>
        {viewable.length > 1 && (
          <GalleryPagerIndicator
            count={viewable.length}
            activeIndex={activeIndex}
          />
        )}
      </GalleryViewerFrame>
    </ThemeProvider>
  )
}

/*
 * Pager events bubble through the React tree, and the modal the viewer is
 * shown in keeps its place in that tree. Without this, paging here would also
 * drive the pager of the screen the viewer was opened from, e.g. switching
 * Atmosphere tabs.
 */
function stopPagerEvent(e: {stopPropagation: () => void}) {
  e.stopPropagation()
}

/** The black, full-screen, modal surface everything sits on. */
function GalleryViewerFrame({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <View
      testID="galleryViewer"
      aria-modal
      accessibilityViewIsModal
      style={[a.absolute, a.inset_0, {backgroundColor: t.palette.black}]}>
      {children}
    </View>
  )
}

/** One gallery: its photos side by side, with chrome over the top. */
function GalleryPage({
  gallery,
  isActive,
  onClose,
}: {
  gallery: app.bsky.embed.external.ViewGallery
  /** Whether this is the gallery on screen, rather than a neighbor. */
  isActive: boolean
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const images = getGalleryImages(gallery)
  const [photoIndex, setPhotoIndex] = useState(0)
  const total = images.length

  return (
    <View
      testID={isActive ? 'galleryViewerActivePage' : undefined}
      accessibilityElementsHidden={!isActive}
      importantForAccessibility={isActive ? 'auto' : 'no-hide-descendants'}
      style={a.flex_1}>
      <PagerView
        testID="galleryViewerPhotos"
        initialPage={0}
        scrollEnabled={total > 1}
        overdrag={total > 1}
        onPageSelected={e => {
          e.stopPropagation()
          setPhotoIndex(e.nativeEvent.position)
        }}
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

/**
 * A progress segment per photo, filled up to the current one, then the close
 * button and the photo count. A single photo gets only the close button.
 */
function TopChrome({
  total,
  photoIndex,
  onClose,
}: {
  total: number
  photoIndex: number
  onClose: () => void
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const hasPaging = total > 1
  const position = photoIndex + 1

  return (
    <View
      pointerEvents="box-none"
      style={[
        a.absolute,
        a.top_0,
        a.left_0,
        a.right_0,
        a.gap_md,
        {
          paddingTop: insets.top + tokens.space.sm,
          paddingLeft: insets.left + tokens.space.md,
          paddingRight: insets.right + tokens.space.md,
        },
      ]}>
      {hasPaging && (
        <View
          testID="galleryViewerProgress"
          accessible={false}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
          style={[a.flex_row, a.gap_xs]}>
          {Array.from({length: total}, (_, index) => (
            <View
              key={index}
              style={[
                a.flex_1,
                a.rounded_full,
                {
                  height: 2,
                  backgroundColor:
                    index <= photoIndex
                      ? t.palette.white
                      : utils.alpha(t.palette.white, 0.3),
                },
              ]}
            />
          ))}
        </View>
      )}
      <View
        pointerEvents="box-none"
        style={[a.flex_row, a.align_center, a.justify_between]}>
        <CircleChromeButton
          testID="galleryViewerClose"
          icon={CloseIcon}
          label={l`Close gallery`}
          onPress={onClose}
        />
        {hasPaging && (
          <Text
            testID="galleryViewerCount"
            accessibilityLabel={l({
              message: `Photo ${position} of ${total}`,
              comment:
                'Accessibility label for which photo of a gallery is showing.',
            })}
            accessibilityHint=""
            style={[
              a.text_sm,
              a.font_semi_bold,
              {color: t.palette.white, fontVariant: ['tabular-nums']},
            ]}>
            {l({
              message: `${position} / ${total}`,
              comment:
                'Which photo of a gallery is showing, e.g. “2 / 5”. Keep it short.',
            })}
          </Text>
        )}
      </View>
    </View>
  )
}

/**
 * Over a dark gradient: who posted the gallery and where, its caption, the
 * favorite button, and a link out to the app it's on.
 */
function BottomChrome({
  gallery,
}: {
  gallery: app.bsky.embed.external.ViewGallery
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const author = getAssociatedProfile(gallery.associatedProfiles)
  const provider = getAtmosphereProvider(gallery.providerId)
  const caption = gallery.description.trim() || gallery.title
  const openLabel = provider
    ? l({
        message: `Open in ${provider.name}`,
        comment:
          'Button that opens a photo gallery in the app it was posted on, e.g. “Open in Grain”.',
      })
    : l({
        message: 'Open gallery',
        comment:
          'Button that opens a photo gallery on the website it was posted on.',
      })

  return (
    <View
      pointerEvents="box-none"
      style={[a.absolute, a.bottom_0, a.left_0, a.right_0]}>
      <View pointerEvents="none" style={[a.absolute, a.inset_0, {top: -96}]}>
        <LinearGradient
          colors={[
            utils.alpha(t.palette.black, 0),
            utils.alpha(t.palette.black, 0.5),
            utils.alpha(t.palette.black, 0.85),
          ]}
          locations={[0, 0.35, 1]}
          style={[a.absolute, a.inset_0]}
        />
      </View>
      <View
        pointerEvents="box-none"
        style={[
          a.gap_md,
          a.pt_lg,
          {
            paddingBottom: insets.bottom + tokens.space.lg,
            paddingLeft: insets.left + tokens.space.lg,
            paddingRight: insets.right + tokens.space.lg,
          },
        ]}>
        {author && (
          <Author
            profile={author}
            createdAt={gallery.createdAt}
            provider={provider}
          />
        )}
        {!!caption && (
          <Text
            testID="galleryViewerCaption"
            emoji
            numberOfLines={3}
            style={[a.text_md, a.leading_snug, {color: t.palette.white}]}>
            {caption}
          </Text>
        )}
        <View
          pointerEvents="box-none"
          style={[a.flex_row, a.align_center, a.justify_between, a.gap_md]}>
          <LikeButton
            view={gallery}
            kind="favorite"
            testID="galleryViewerFavorite"
          />
          <Link
            testID="galleryViewerOpen"
            to={gallery.uri}
            preferNativeApp
            label={openLabel}
            accessibilityHint=""
            size="small"
            color="secondary">
            <ButtonText>{openLabel}</ButtonText>
          </Link>
        </View>
      </View>
    </View>
  )
}

/** The author's avatar and name, and when and where the gallery was posted. */
function Author({
  profile,
  createdAt,
  provider,
}: {
  profile: app.bsky.actor.defs.ProfileViewBasic
  createdAt?: string
  provider?: AtmosphereProvider
}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(profile, moderationOpts)
    : undefined
  const name = sanitizeDisplayName(
    profile.displayName || sanitizeHandle(profile.handle),
    moderation?.ui('displayName'),
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <UserAvatar
        type="user"
        size={32}
        avatar={profile.avatar}
        moderation={moderation?.ui('avatar')}
      />
      <View style={[a.flex_1]}>
        <Text
          testID="galleryViewerAuthor"
          emoji
          numberOfLines={1}
          style={[
            a.text_md,
            a.font_semi_bold,
            a.leading_snug,
            {color: t.palette.white},
          ]}>
          {name}
        </Text>
        <PostedMeta createdAt={createdAt} provider={provider} />
      </View>
    </View>
  )
}

/** When and on which app the gallery was posted, or whichever is known. */
function PostedMeta({
  createdAt,
  provider,
}: {
  createdAt?: string
  provider?: AtmosphereProvider
}) {
  const t = useTheme()
  const style = [a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]

  if (!createdAt) {
    if (!provider) return null
    return (
      <Text numberOfLines={1} style={style}>
        <Trans comment='The app a photo gallery is on, e.g. "on Grain". The app name includes its icon.'>
          on <AppName app={provider}>{provider.name}</AppName>
        </Trans>
      </Text>
    )
  }

  return (
    <TimeElapsed timestamp={createdAt} timeToString={formatTimeAgo}>
      {({timeElapsed}) => (
        <Text numberOfLines={1} style={style}>
          {provider ? (
            <Trans comment='When and on which app a photo gallery was posted, e.g. "6h ago · on Grain". {timeElapsed} is already translated. The app name includes its icon.'>
              {timeElapsed} · on{' '}
              <AppName app={provider}>{provider.name}</AppName>
            </Trans>
          ) : (
            timeElapsed
          )}
        </Text>
      )}
    </TimeElapsed>
  )
}

/**
 * A short track on the right edge with a thumb for the current gallery, so
 * any number of galleries fits.
 */
function GalleryPagerIndicator({
  count,
  activeIndex,
}: {
  count: number
  activeIndex: number
}) {
  const t = useTheme()
  const insets = useSafeAreaInsets()
  const thumbLength = Math.max(INDICATOR_LENGTH / count, 8)
  const thumbOffset =
    ((INDICATOR_LENGTH - thumbLength) * activeIndex) / Math.max(count - 1, 1)

  return (
    <View
      testID="galleryViewerPagerIndicator"
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        a.absolute,
        a.rounded_full,
        a.overflow_hidden,
        {
          top: '50%',
          right: insets.right + tokens.space.xs,
          width: INDICATOR_WIDTH,
          height: INDICATOR_LENGTH,
          marginTop: -INDICATOR_LENGTH / 2,
          backgroundColor: utils.alpha(t.palette.white, 0.3),
        },
      ]}>
      <View
        style={[
          a.absolute,
          a.left_0,
          a.right_0,
          a.rounded_full,
          {
            top: thumbOffset,
            height: thumbLength,
            backgroundColor: t.palette.white,
          },
        ]}
      />
    </View>
  )
}
