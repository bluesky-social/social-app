import {View} from 'react-native'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {LinearGradient} from 'expo-linear-gradient'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, tokens, useTheme, utils} from '#/alf'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {Author} from '#/components/atmosphere/GalleryViewer/Author'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {ButtonText} from '#/components/Button'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** How far above the bottom text the photo starts to fade to black. */
const FADE_HEIGHT = 160
/** How dark the fade gets, behind the author, caption and buttons. */
const FADE_OPACITY = 0.82

/**
 * Over a dark gradient: who posted the gallery and where, its caption, the
 * favorite button, and a link out to the app it's on.
 */
export function BottomChrome({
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
      {/*
       * A fixed-height fade above the text, so the photo darkens the same
       * way whatever the caption's length, and the author row always sits on
       * near-black even over a light photo.
       */}
      <View
        pointerEvents="none"
        style={[a.absolute, a.left_0, a.right_0, {top: -FADE_HEIGHT}]}>
        <LinearGradient
          colors={[
            utils.alpha(t.palette.black, 0),
            utils.alpha(t.palette.black, 0.12),
            utils.alpha(t.palette.black, 0.35),
            utils.alpha(t.palette.black, 0.6),
            utils.alpha(t.palette.black, FADE_OPACITY),
          ]}
          locations={[0, 0.25, 0.5, 0.75, 1]}
          style={{height: FADE_HEIGHT}}
        />
      </View>
      <View
        pointerEvents="none"
        style={[
          a.absolute,
          a.inset_0,
          {backgroundColor: utils.alpha(t.palette.black, FADE_OPACITY)},
        ]}
      />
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
