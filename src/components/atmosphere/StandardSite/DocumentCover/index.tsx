import {type StyleProp, View, type ViewStyle} from 'react-native'
import {type ImageProps} from 'expo-image'
import {useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {shareUrl} from '#/lib/sharing'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, ThemeProvider, useTheme} from '#/alf'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {Byline} from '#/components/atmosphere/StandardSite/DocumentCover/Byline'
import {
  BANNER_ASPECT_RATIO,
  CoverImage,
  IMAGE_ASPECT_RATIO,
} from '#/components/atmosphere/StandardSite/DocumentCover/CoverImage'
import {Footer} from '#/components/atmosphere/StandardSite/DocumentCover/Footer'
import {useCoverTheme} from '#/components/atmosphere/StandardSite/DocumentCover/useCoverTheme'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app} from '#/lexicons'

export {IMAGE_ASPECT_RATIO}

/**
 * Gives a card in its publication's colors room to show them. A plain card
 * has nothing to fill the space with, so it stays as tall as its text.
 */
const COLOR_CARD_MIN_HEIGHT = 200

/**
 * An article card: one surface, read top to bottom as title, description, who
 * wrote it, then actions on the left and the app it's on on the right. The
 * article's image sits above them and fades into the body, which continues
 * the color along the image's bottom edge. An article without an image
 * borrows its author's profile banner. Failing that the card takes the
 * publication's colors, when they're legible, with the publication's icon in
 * the corner. With none of those it's a plain card, as tall as its text.
 */
export function DocumentCover({
  view,
  onPressCallback,
  onShareCallback,
  imagePriority = 'normal',
  edgeToEdge = false,
  hideByline = false,
  hideMenu = false,
  recommenders = [],
  style,
}: ssTypes.PublicApiProps & {
  view: app.bsky.embed.external.ViewArticle
  /**
   * Full width with square corners and no border, and a tighter body, for a
   * feed where a header above each card separates them.
   */
  edgeToEdge?: boolean
  /** For a card under a header that already names its author. */
  hideByline?: boolean
  /** For a card under a header that holds its menu. */
  hideMenu?: boolean
  /**
   * People known to have recommended it, e.g. from the feed around it,
   * already moderated. Shown first among its recommenders' faces.
   */
  recommenders?: app.bsky.actor.defs.ProfileViewBasic[]
  /** Set 'high' for cards near the top of a feed, so they load first. */
  imagePriority?: ImageProps['priority']
  style?: StyleProp<ViewStyle>
}) {
  const {t: l} = useLingui()
  const appTheme = useTheme()
  const haptics = useHaptics()
  const logPress = useLogContentPress()
  const author = getAssociatedProfile(view.associatedProfiles)
  const publication = view.publisher
  const {
    image,
    publicationTheme,
    onImageLoad,
    themeName,
    bodyColor,
    cardColor,
    color,
    subtleColor,
    labelColor,
  } = useCoverTheme(view)
  const hasImage = !!image
  const isColorCard = !hasImage && !!publicationTheme
  const description = view.description.trim()
  const label = view.title || l`Open link to ${toNiceDomain(view.uri)}`

  const linkProps = {
    to: view.uri,
    shouldProxy: true,
    // Titles are the article's own, not a claim about where it links.
    disableMismatchWarning: true,
    accessibilityHint: '',
    onPress: () => {
      haptics.tap()
      onPressCallback?.()
    },
    onLongPress: IS_NATIVE
      ? () => {
          haptics.longPress()
          onShareCallback?.()
          void shareUrl(view.uri)
        }
      : undefined,
  }
  const publicationLabel = publication
    ? l({
        message: `Open publication: ${publication.title}`,
        comment:
          'Accessibility label for a link to the publication an article was published in. {title} is its name, written by its author.',
      })
    : ''

  return (
    <ThemeProvider theme={themeName}>
      <View
        testID="documentCover"
        style={[
          a.w_full,
          a.overflow_hidden,
          !edgeToEdge && [a.rounded_lg, a.border],
          appTheme.atoms.bg_contrast_25,
          appTheme.atoms.border_contrast_low,
          hasImage && {backgroundColor: bodyColor},
          isColorCard && {
            minHeight: COLOR_CARD_MIN_HEIGHT,
            backgroundColor: publicationTheme.accent,
          },
          style,
        ]}>
        {hasImage && (
          <Link
            {...linkProps}
            testID="documentCoverImage"
            label={label}
            style={[
              a.w_full,
              {
                aspectRatio: view.image
                  ? IMAGE_ASPECT_RATIO
                  : BANNER_ASPECT_RATIO,
              },
            ]}>
            <CoverImage
              image={image}
              priority={imagePriority}
              fadeColor={bodyColor}
              onLoad={onImageLoad}
            />
          </Link>
        )}
        {/*
         * Only a real logo earns the corner. The letter placeholder says
         * nothing the byline doesn't.
         */}
        {!hasImage && publication?.logo && (
          <View style={[a.flex_row, a.px_lg, a.pt_lg]}>
            <Link
              testID="documentCoverPublicationIcon"
              to={publication.uri}
              shouldProxy
              onPress={() => logPress('publication')}
              label={publicationLabel}
              accessibilityHint=""
              style={a.rounded_sm}>
              <PublicationIcon view={publication} size={32} />
            </Link>
          </View>
        )}

        <View style={[a.pointer_events_box_none, !hasImage && a.flex_1]}>
          <View
            testID="documentCoverBody"
            style={[
              a.gap_sm,
              a.px_lg,
              /*
               * The actions sit a little apart from the text above them, and
               * the card gives them as much room again below.
               */
              edgeToEdge
                ? {gap: 6, paddingTop: 10, paddingBottom: 12}
                : {paddingTop: 12, paddingBottom: 20},
              a.pointer_events_box_none,
              !hasImage && a.flex_1,
              /*
               * With no image above it, the text gets as much room on top as
               * the actions get below, or more under a logo in the corner.
               */
              !hasImage && {
                paddingTop: publication?.logo ? 32 : edgeToEdge ? 12 : 20,
              },
            ]}>
            {/*
             * A card held open by its min height keeps its spare room above
             * the title, so the text sits low with the actions, not apart.
             */}
            {isColorCard && (
              <View testID="documentCoverSpacer" style={a.flex_1} />
            )}
            {!!view.title && (
              <InlineLinkText
                {...linkProps}
                testID="documentCoverTitle"
                label={label}
                emoji
                numberOfLines={3}
                style={[a.text_xl, a.font_bold, a.leading_tight, {color}]}>
                {view.title}
              </InlineLinkText>
            )}
            {!!description && (
              <Text
                emoji
                numberOfLines={2}
                style={[a.text_sm, a.leading_snug, {color}]}>
                {description}
              </Text>
            )}
            {!hideByline && (
              <Byline
                author={author}
                publication={publication}
                publicationLabel={publicationLabel}
                showPublicationIcon={hasImage && !!publication?.logo}
                color={color}
                subtleColor={subtleColor}
              />
            )}
            <Footer
              view={view}
              author={author}
              recommenders={recommenders}
              edgeToEdge={edgeToEdge}
              hideMenu={hideMenu}
              color={color}
              labelColor={labelColor}
              cardColor={cardColor}
            />
          </View>
        </View>
      </View>
    </ThemeProvider>
  )
}
