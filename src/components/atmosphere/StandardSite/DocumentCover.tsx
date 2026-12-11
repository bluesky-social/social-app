import {useState} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image, type ImageProps} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeProfileLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {STALE} from '#/state/queries'
import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {ActionChips} from '#/components/atmosphere/ActionChips'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {useImageEdgeColor} from '#/components/atmosphere/edgeColor'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {isActorHidden} from '#/components/atmosphere/moderation'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {
  getImageBodyColor,
  getPublicationCardTheme,
} from '#/components/atmosphere/StandardSite/cardTheme'
import {DocumentMenu} from '#/components/atmosphere/StandardSite/Document'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {isLightColor} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {AvatarStack} from '#/components/AvatarStack'
import {PageText_Stroke2_Corner0_Rounded as ArticleIcon} from '#/components/icons/Page'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app} from '#/lexicons'

/** The shape of a link preview image, which is what articles' images are. */
export const IMAGE_ASPECT_RATIO = 1.91
/**
 * A profile banner's own shape. A card that borrows one keeps it, so the
 * banner isn't cropped and the card stays short.
 */
const BANNER_ASPECT_RATIO = 3
/** Fades a loaded image in over the card's color, instead of popping it in. */
const IMAGE_TRANSITION = 200
/** How much of the image, from its bottom up, fades into the body. */
const IMAGE_FADE_HEIGHT = '30%'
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
  const provider = getAtmosphereProvider(
    view.providerId ?? publication?.providerId,
  )
  const publicationTheme = publication && getPublicationCardTheme(publication)
  const banner = useAuthorBanner(view.image ? undefined : author)
  const image = view.image || banner
  const hasImage = !!image
  const isColorCard = !hasImage && !!publicationTheme
  // Read once the card's own image has loaded; see `useImageEdgeColor`.
  const [imageLoaded, setImageLoaded] = useState(false)
  const edgeColor = useImageEdgeColor(image, {enabled: imageLoaded})
  const edgeBody = edgeColor ? getImageBodyColor(edgeColor) : undefined
  const description = view.description.trim()
  const label = view.title || l`Open link to ${toNiceDomain(view.uri)}`

  /*
   * The details sit on the image's edge color or the publication's color, so
   * the controls use whichever theme reads on it. A plain card follows the
   * app's theme. Until the edge color is read the body is dark.
   */
  let themeName = appTheme.name
  if (hasImage) {
    themeName = edgeBody?.isLight ? 'light' : 'dark'
  } else if (publicationTheme) {
    themeName = isLightColor(publicationTheme.accentForeground)
      ? 'dark'
      : 'light'
  }
  const t = useTheme(themeName)
  const bodyColor = edgeBody?.color ?? t.atoms.bg_contrast_25.backgroundColor
  /* What the footer sits on, for the ring around the recommenders' faces. */
  const cardColor = hasImage
    ? bodyColor
    : (publicationTheme?.accent ?? t.atoms.bg_contrast_25.backgroundColor)
  let color = t.atoms.text.color
  if (!hasImage && publicationTheme) color = publicationTheme.accentForeground
  const subtleColor = utils.alpha(color, 0.75)
  const labelColor = utils.alpha(color, 0.65)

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
            <Image
              source={{uri: image}}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              loading="lazy"
              priority={imagePriority}
              transition={IMAGE_TRANSITION}
              useAppleWebpCodec
              onLoad={() => setImageLoaded(true)}
              style={[a.absolute, a.inset_0]}
            />
            <LinearGradient
              testID="documentCoverGradient"
              pointerEvents="none"
              colors={[
                utils.alpha(bodyColor, 0),
                utils.alpha(bodyColor, 0.45),
                utils.alpha(bodyColor, 0.85),
                bodyColor,
              ]}
              locations={[0, 0.45, 0.8, 1]}
              style={[
                a.absolute,
                a.left_0,
                a.right_0,
                // Past the edge, so no line of the image shows under it.
                {bottom: -1, height: IMAGE_FADE_HEIGHT},
              ]}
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
            <View
              style={[
                a.flex_row,
                a.align_center,
                a.gap_sm,
                {marginTop: edgeToEdge ? 4 : 8},
              ]}>
              {/* The app it's on, or what it is, quieter than the title. */}
              <View style={[a.flex_1, a.flex_row, a.align_center]}>
                {provider ? (
                  <AppName app={provider} color={labelColor}>
                    {provider.name}
                  </AppName>
                ) : (
                  <View
                    testID="documentCoverArticleLabel"
                    style={[a.flex_row, a.align_center, a.gap_xs]}>
                    <ArticleIcon size="sm" style={{color: labelColor}} />
                    <Text
                      style={[
                        a.text_sm,
                        a.font_semi_bold,
                        {color: labelColor},
                      ]}>
                      <Trans comment="Label in the corner of an article card when the app it was published on is not known.">
                        Article
                      </Trans>
                    </Text>
                  </View>
                )}
                <Recommenders
                  view={view}
                  leading={recommenders}
                  ringColor={cardColor}
                />
              </View>
              <ActionChips color={color}>
                <LikeButton
                  view={view}
                  kind="recommend"
                  testID="documentCoverRecommend"
                />
                <AtmosphereShareMenu item={view} />
                {!hideMenu && (
                  <DocumentMenu view={view} author={author} transparent />
                )}
              </ActionChips>
            </View>
          </View>
        </View>
      </View>
    </ThemeProvider>
  )
}

/**
 * Up to three faces of people who recommended the article, beside the label
 * in the footer: the ones passed in first, then people the viewer follows,
 * then anyone the view previews. Leaves out the viewer and moderated actors.
 */
function Recommenders({
  view,
  leading,
  ringColor,
}: {
  view: app.bsky.embed.external.ViewArticle
  leading: app.bsky.actor.defs.ProfileViewBasic[]
  ringColor: string
}) {
  const moderationOpts = useModerationOpts()
  const {currentAccount} = useSession()
  if (!moderationOpts) return null

  const seen = new Set<string>()
  const profiles = [
    ...leading,
    ...(view.viewer?.knownLikers ?? []),
    ...(view.likers ?? []),
  ]
    .filter(profile => {
      if (
        profile.did === currentAccount?.did ||
        seen.has(profile.did) ||
        isActorHidden(profile, moderationOpts)
      ) {
        return false
      }
      seen.add(profile.did)
      return true
    })
    .slice(0, 3)
  if (!profiles.length) return null

  return (
    <View
      testID="documentCoverRecommenders"
      accessible={false}
      pointerEvents="none"
      style={a.ml_sm}>
      <AvatarStack
        profiles={profiles}
        size={20}
        overlap={6}
        backgroundColor={ringColor}
      />
    </View>
  )
}

/**
 * The author's profile banner, for an article with no image of its own. The
 * article's view only carries the author's basic profile, so this loads the
 * full one. Pass no author to skip it.
 */
function useAuthorBanner(author?: app.bsky.actor.defs.ProfileViewBasic) {
  const moderationOpts = useModerationOpts()
  const {data: profile} = useProfileQuery({
    did: author?.did,
    staleTime: STALE.MINUTES.FIVE,
  })
  if (!author || !profile?.banner) return undefined
  if (
    moderationOpts &&
    moderateProfile(profile, moderationOpts).ui('banner').blur
  ) {
    return undefined
  }
  return profile.banner
}

/**
 * Who wrote the article and the publication it's in, each linked. Without an
 * author, the publication stands in for them.
 */
function Byline({
  author,
  publication,
  publicationLabel,
  showPublicationIcon,
  color,
  subtleColor,
}: {
  author?: app.bsky.actor.defs.ProfileViewBasic
  publication?: app.bsky.embed.external.ViewArticlePublication
  publicationLabel: string
  /** Set when the publication has a logo the card doesn't already show in its corner. */
  showPublicationIcon: boolean
  color: string
  subtleColor: string
}) {
  const {t: l} = useLingui()
  const logPress = useLogContentPress()
  const onAuthorPress = useCardAuthorPress()
  const moderationOpts = useModerationOpts()

  const publicationLink = (bold: boolean) =>
    publication && (
      <InlineLinkText
        testID="documentCoverPublication"
        to={publication.uri}
        shouldProxy
        disableMismatchWarning
        onPress={() => logPress('publication')}
        label={publicationLabel}
        emoji
        style={[
          bold ? [a.text_md, a.font_bold] : a.text_sm,
          a.leading_snug,
          {color: bold ? color : subtleColor},
        ]}>
        {publication.title}
      </InlineLinkText>
    )

  if (!author) {
    if (!publication) return null
    return (
      <View style={[a.flex_row, a.align_center, a.gap_sm]}>
        {showPublicationIcon && (
          <PublicationIcon view={publication} size={24} />
        )}
        <Text numberOfLines={1} style={[a.flex_shrink, a.leading_snug]}>
          {publicationLink(true)}
        </Text>
      </View>
    )
  }

  const moderation = moderationOpts
    ? moderateProfile(author, moderationOpts)
    : undefined
  const handle = sanitizeHandle(author.handle, '@')
  const name = sanitizeDisplayName(
    author.displayName || sanitizeHandle(author.handle),
    moderation?.ui('displayName'),
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <PreviewableUserAvatar
        type="user"
        size={24}
        profile={author}
        moderation={moderation?.ui('avatar')}
        onBeforePress={() => onAuthorPress(author.did)}
      />
      <Text
        emoji
        numberOfLines={1}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.leading_snug,
          {color: subtleColor},
        ]}>
        <InlineLinkText
          testID="documentCoverAuthor"
          to={makeProfileLink(author)}
          onPress={() => onAuthorPress(author.did)}
          label={l`View profile of ${handle}`}
          accessibilityHint=""
          emoji
          style={[a.text_md, a.font_bold, a.leading_snug, {color}]}>
          {name}
        </InlineLinkText>
        {publication && (
          <Trans comment="After an article author's name: the publication the article was published in, e.g. “in Slow Web Quarterly”. The name links to the publication.">
            {' '}
            in {publicationLink(false)}
          </Trans>
        )}
      </Text>
    </View>
  )
}
