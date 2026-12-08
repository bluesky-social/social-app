import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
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
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {KnownLikers} from '#/components/atmosphere/Likes/KnownLikers'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {
  DocumentMenu,
  type DocumentRecommenders,
} from '#/components/atmosphere/StandardSite/Document'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {
  getLegiblePublicationTheme,
  isLightColor,
} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {PageText_Stroke2_Corner0_Rounded as ArticleIcon} from '#/components/icons/Page'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app} from '#/lexicons'

/**
 * An article card laid out like a gallery's `PhotoCard`: one surface, read
 * top to bottom as title, description, who wrote it, then actions on the left
 * and the app it's on on the right. The article's image fills the card when it
 * has one. Otherwise the card takes the publication's colors, when they're
 * legible, with the publication's icon in the corner.
 */
export function DocumentCover({
  view,
  recommenders,
  onPressCallback,
  onShareCallback,
  style,
}: ssTypes.PublicApiProps & {
  view: app.bsky.embed.external.ViewArticle
  /** Shown ahead of the view's `knownLikers`. */
  recommenders?: DocumentRecommenders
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
  const publicationTheme =
    publication && getLegiblePublicationTheme(publication)
  const hasImage = !!view.image
  const description = view.description.trim()
  const label = view.title || l`Open link to ${toNiceDomain(view.uri)}`

  /*
   * The details sit on the image or the publication's color, so the controls
   * use whichever theme reads on it. A plain card follows the app's theme.
   */
  let themeName = appTheme.name
  if (hasImage) {
    themeName = 'dark'
  } else if (publicationTheme) {
    themeName = isLightColor(publicationTheme.accentForeground)
      ? 'dark'
      : 'light'
  }
  const t = useTheme(themeName)
  let color = t.atoms.text.color
  if (hasImage) color = t.palette.white
  else if (publicationTheme) color = publicationTheme.accentForeground
  const subtleColor = utils.alpha(color, 0.75)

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
          a.rounded_lg,
          a.border,
          appTheme.atoms.bg_contrast_25,
          appTheme.atoms.border_contrast_low,
          hasImage && {aspectRatio: 1, minHeight: 320},
          !hasImage &&
            publicationTheme && {backgroundColor: publicationTheme.accent},
          style,
        ]}>
        {hasImage && (
          <Link
            {...linkProps}
            testID="documentCoverImage"
            label={label}
            style={[a.absolute, a.inset_0]}>
            <Image
              source={{uri: view.image}}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              loading="lazy"
              useAppleWebpCodec
              style={[a.absolute, a.inset_0]}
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

        <View
          style={[
            a.pointer_events_box_none,
            hasImage && [a.absolute, a.bottom_0, a.left_0, a.right_0],
          ]}>
          {hasImage && (
            <View
              pointerEvents="none"
              style={[a.absolute, a.inset_0, {top: -120}]}>
              <LinearGradient
                testID="documentCoverGradient"
                colors={[
                  utils.alpha(t.atoms.bg.backgroundColor, 0),
                  utils.alpha(t.atoms.bg.backgroundColor, 0.15),
                  utils.alpha(t.atoms.bg.backgroundColor, 0.55),
                  utils.alpha(t.atoms.bg.backgroundColor, 0.85),
                  utils.alpha(t.atoms.bg.backgroundColor, 0.96),
                ]}
                locations={[0, 0.2, 0.45, 0.75, 1]}
                style={[a.absolute, a.inset_0]}
              />
            </View>
          )}
          <View
            style={[
              a.gap_sm,
              a.p_lg,
              a.pointer_events_box_none,
              /* Room under the logo in the corner, when there is one. */
              !hasImage && !!publication?.logo && {paddingTop: 32},
            ]}>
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
            <Byline
              author={author}
              publication={publication}
              publicationLabel={publicationLabel}
              showPublicationIcon={hasImage && !!publication?.logo}
              color={color}
              subtleColor={subtleColor}
            />
            <View style={[a.flex_row, a.align_center, a.gap_lg]}>
              <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                <LikeButton
                  view={view}
                  kind="recommend"
                  testID="documentCoverRecommend"
                />
                <KnownLikers
                  view={view}
                  leadingProfiles={recommenders?.actors}
                />
              </View>
              <AtmosphereShareMenu item={view} />
              <DocumentMenu view={view} author={author} transparent />
              {provider ? (
                <Text
                  numberOfLines={1}
                  style={[a.flex_shrink, a.ml_auto, a.text_sm, {color}]}>
                  <Trans comment='The app an article is on, e.g. "on Leaflet". The app name includes its icon.'>
                    on{' '}
                    <AppName app={provider} color={color}>
                      {provider.name}
                    </AppName>
                  </Trans>
                </Text>
              ) : (
                /*
                 * Without a known app to name, say what this is, so the card
                 * isn't mistaken for a post or a link.
                 */
                <View
                  testID="documentCoverArticleLabel"
                  style={[a.flex_row, a.align_center, a.gap_xs, a.ml_auto]}>
                  <ArticleIcon size="sm" style={{color}} />
                  <Text style={[a.text_sm, a.font_semi_bold, {color}]}>
                    <Trans comment="Label in the corner of an article card when the app it was published on is not known.">
                      Article
                    </Trans>
                  </Text>
                </View>
              )}
            </View>
          </View>
        </View>
      </View>
    </ThemeProvider>
  )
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
