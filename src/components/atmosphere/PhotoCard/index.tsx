import {useState} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {useReducedMotion} from 'react-native-reanimated'
import {Image, type ImageProps} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {moderateProfile} from '@bsky/sdk/moderation'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, native, ThemeProvider, useTheme, utils, web} from '#/alf'
import {ActionChips} from '#/components/atmosphere/ActionChips'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {
  getAssociatedProfile,
  getGalleryImages,
} from '#/components/atmosphere/content'
import {useOpenGalleryViewer} from '#/components/atmosphere/GalleryViewer/scope'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {PhotoCardBlur} from '#/components/atmosphere/PhotoCard/Blur'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {type app, social} from '#/lexicons'

/** A gallery cover with a static photo stack and readable, overlaid details. */
/** Fades a loaded image in over the card's color, instead of popping it in. */
const IMAGE_TRANSITION = 200

export function PhotoCard({
  view,
  blur = true,
  onPressCallback,
  imagePriority = 'normal',
  edgeToEdge = false,
  hideAuthor = false,
  hideMenu = false,
  style,
}: {
  view: app.bsky.embed.external.ViewGallery
  /**
   * Full width with square corners and no border, and a tighter body, for a
   * feed where a header above each card separates them.
   */
  edgeToEdge?: boolean
  /** For a card under a header that already names its author. */
  hideAuthor?: boolean
  /** For a card under a header that holds its menu. */
  hideMenu?: boolean
  /** Set 'high' for cards near the top of a feed, so they load first. */
  imagePriority?: ImageProps['priority']
  /** Set false to use the gradient-only fallback. Web only; native never blurs. */
  blur?: boolean
  /** Called when the gallery's primary link is pressed. */
  onPressCallback?: () => void
  style?: StyleProp<ViewStyle>
}) {
  const {t: l} = useLingui()
  /*
   * The details sit on the photo, so they always use the dark theme to stay
   * legible. The card's frame follows the app theme like other cards.
   */
  const t = useTheme('dark')
  const appTheme = useTheme()
  const logPress = useLogContentPress()
  const sendFeedback = useAtmosphereFeedback()
  const openViewer = useOpenGalleryViewer(view.uri)
  const images = getGalleryImages(view)
  const author = getAssociatedProfile(view.associatedProfiles)
  const provider = getAtmosphereProvider(view.providerId)
  const caption = view.description.trim() || view.title
  const photoCount = Math.max(images.length, view.photoCount ?? 0)
  const photosLabel = l({
    message: plural(photoCount, {one: '# photo', other: '# photos'}),
    comment: 'Number of photos in a gallery, read out by screen readers.',
  })

  if (!images.length || !author) return null

  const linkProps = {
    to: view.uri,
    preferNativeApp: true,
    disableMismatchWarning: true,
    accessibilityHint: '',
    onPress: () => {
      logPress()
      sendFeedback?.('app.bsky.feed.defs#clickthroughItem')
      onPressCallback?.()
      if (openViewer) {
        openViewer()
        // Stops the link from opening the gallery's app too.
        return false
      }
    },
  }
  const galleryLabel = view.title
    ? l({
        message: `Open gallery: ${view.title}`,
        comment:
          'Accessibility label for a link to a photo gallery. {title} is its name, written by its author.',
      })
    : l`Open photo gallery`

  return (
    <ThemeProvider theme="dark">
      <View
        testID="photoCard"
        style={[
          a.w_full,
          a.overflow_hidden,
          !edgeToEdge && [a.rounded_lg, a.border],
          appTheme.atoms.bg_contrast_25,
          appTheme.atoms.border_contrast_low,
          {aspectRatio: 9 / 10, minHeight: 360},
          style,
        ]}>
        <View style={[a.absolute, a.inset_0]}>
          <Link
            {...linkProps}
            testID="photoCardCover"
            label={
              images[0].alt
                ? `${images[0].alt}, ${photosLabel}`
                : `${galleryLabel}, ${photosLabel}`
            }
            style={[a.absolute, a.inset_0]}>
            <Image
              source={{uri: images[0].thumbnail}}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              priority={imagePriority}
              transition={IMAGE_TRANSITION}
              style={[a.absolute, a.inset_0]}
            />
            <PhotoStack images={images} photoCount={photoCount} />
          </Link>
        </View>
        <PhotoCardBlur uri={images[0].thumbnail} enabled={blur} />

        <View
          style={[
            a.absolute,
            a.bottom_0,
            a.left_0,
            a.right_0,
            a.pointer_events_box_none,
          ]}>
          <View
            pointerEvents="none"
            style={[a.absolute, a.inset_0, {top: -160}]}>
            <LinearGradient
              testID="photoCardGradient"
              colors={[
                utils.alpha(t.atoms.bg.backgroundColor, 0),
                utils.alpha(t.atoms.bg.backgroundColor, 0.035),
                utils.alpha(t.atoms.bg.backgroundColor, 0.15),
                utils.alpha(t.atoms.bg.backgroundColor, 0.43),
                utils.alpha(t.atoms.bg.backgroundColor, 0.7),
                utils.alpha(t.atoms.bg.backgroundColor, 0.88),
                utils.alpha(t.atoms.bg.backgroundColor, 0.96),
              ]}
              locations={[0, 0.15, 0.3, 0.5, 0.7, 0.85, 1]}
              style={[a.absolute, a.inset_0]}
            />
          </View>
          <View
            style={[
              a.gap_sm,
              a.px_lg,
              a.pt_lg,
              edgeToEdge ? {gap: 6, paddingBottom: 12} : {paddingBottom: 20},
              a.pointer_events_box_none,
            ]}>
            {!hideAuthor && <Author profile={author} />}
            {!!caption && (
              <Text
                emoji
                numberOfLines={2}
                style={[a.text_sm, a.leading_snug, {color: t.palette.white}]}>
                {caption}
              </Text>
            )}
            <View
              style={[
                a.flex_row,
                a.align_center,
                a.gap_sm,
                {marginTop: edgeToEdge ? 4 : 8},
              ]}>
              {/* The app it's on, quieter than the caption. */}
              <View style={[a.flex_1, a.flex_row, a.align_center]}>
                {provider && (
                  <AppName
                    app={provider}
                    color={utils.alpha(t.palette.white, 0.65)}>
                    {provider.name}
                  </AppName>
                )}
              </View>
              <ActionChips color={t.palette.white} overPhoto>
                <LikeButton
                  view={view}
                  kind="favorite"
                  testID="photoCardFavorite"
                />
                <AtmosphereShareMenu item={view} />
                {!hideMenu && (
                  <AtmosphereCardMenu
                    inline
                    transparent
                    type="photo"
                    item={view}
                    reportableTypes={[social.grain.gallery.$type]}
                    author={author}
                  />
                )}
              </ActionChips>
            </View>
          </View>
        </View>
      </View>
    </ThemeProvider>
  )
}

/** How much further each tile slides from its right neighbor when spread. */
const STACK_SPREAD = 6
/** Settles with a slight overshoot, so the fan feels like it has some give. */
const STACK_EASING = 'cubic-bezier(0.34, 1.4, 0.64, 1)'

/**
 * Decorative previews of the next three photos and any remaining count. On web,
 * hovering fans the tiles out from the right. Clicks pass through to the cover
 * link around it.
 */
function PhotoStack({
  images,
  photoCount,
}: {
  images: ReturnType<typeof getGalleryImages>
  photoCount: number
}) {
  const t = useTheme()
  const reducedMotion = useReducedMotion()
  const [spread, setSpread] = useState(false)
  const previews = images.slice(1, 4)
  const remaining = Math.max(0, photoCount - 1 - previews.length)
  const tileCount = previews.length + (remaining > 0 ? 1 : 0)
  if (!tileCount) return null

  /*
   * The rightmost tile stays anchored while the rest slide further left, and
   * each tile turns a little from its own resting angle, more the further it
   * is from the right. Both states use the same transform list so the browser
   * can interpolate each function rather than a combined matrix.
   */
  const tileStyle = (index: number, rotate: number) => {
    const fromRight = tileCount - 1 - index
    return [
      a.absolute,
      a.overflow_hidden,
      a.rounded_sm,
      {
        left: index * 14,
        width: 32,
        height: 32,
        borderWidth: 2,
        borderColor: t.palette.white,
        transform: [
          {translateX: spread ? -fromRight * STACK_SPREAD : 0},
          {rotate: `${spread ? rotate + 3 - fromRight * 5 : rotate}deg`},
        ],
      },
      !reducedMotion &&
        web({
          transitionProperty: 'transform',
          transitionDuration: '300ms',
          transitionTimingFunction: STACK_EASING,
        }),
    ]
  }

  return (
    <View
      testID="photoCardStack"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...web({
        onPointerEnter: () => setSpread(true),
        onPointerLeave: () => setSpread(false),
      })}
      style={[
        a.absolute,
        {top: 16, right: 16, width: 32 + (tileCount - 1) * 14, height: 36},
        native(a.pointer_events_none),
      ]}>
      {previews.map((image, index) => (
        <View
          key={`${index}:${image.thumbnail}`}
          style={tileStyle(index, index * 6 - 10)}>
          <Image
            source={{uri: image.thumbnail}}
            contentFit="cover"
            accessibilityIgnoresInvertColors
            style={[a.absolute, a.inset_0]}
          />
        </View>
      ))}
      {remaining > 0 && (
        <View
          testID="photoCardRemaining"
          style={[
            tileStyle(previews.length, 4),
            a.align_center,
            a.justify_center,
            {backgroundColor: t.palette.contrast_100},
          ]}>
          <Text style={[a.text_sm, a.font_bold, {color: t.palette.white}]}>
            +{remaining}
          </Text>
        </View>
      )}
    </View>
  )
}

/** The author's avatar, display name and handle, linked to their profile. */
function Author({profile}: {profile: app.bsky.actor.defs.ProfileViewBasic}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(profile, moderationOpts)
    : undefined
  const onAuthorPress = useCardAuthorPress()
  const handle = sanitizeHandle(profile.handle, '@')
  const name = sanitizeDisplayName(
    profile.displayName || sanitizeHandle(profile.handle),
    moderation?.ui('displayName'),
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <PreviewableUserAvatar
        type="user"
        size={24}
        profile={profile}
        moderation={moderation?.ui('avatar')}
        onBeforePress={() => onAuthorPress(profile.did)}
      />
      <InlineLinkText
        testID="photoCardAuthor"
        to={makeProfileLink(profile)}
        onPress={() => onAuthorPress(profile.did)}
        label={l`View profile of ${handle}`}
        accessibilityHint=""
        emoji
        numberOfLines={1}
        style={[a.flex_shrink, a.text_md, a.leading_snug, t.atoms.text]}>
        <Text emoji style={[a.text_md, a.font_bold]}>
          {name}
        </Text>
        {profile.displayName && (
          <Text style={[a.text_sm, {color: t.palette.contrast_800}]}>
            {` ${handle}`}
          </Text>
        )}
      </InlineLinkText>
    </View>
  )
}
