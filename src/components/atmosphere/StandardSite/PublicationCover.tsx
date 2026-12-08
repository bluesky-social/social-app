import {type StyleProp, View, type ViewStyle} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeProfileLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {
  getPublicationAuthor,
  SubscribeButton,
  Subscribers,
} from '#/components/atmosphere/StandardSite/PublicationCard'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {
  getLegiblePublicationTheme,
  isLightColor,
} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {type ItemFocusProps} from '#/components/Gallery'
import {Newspaper_Stroke2_Corner2_Rounded as PublicationLabelIcon} from '#/components/icons/Newspaper'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication
type Profile = app.bsky.actor.defs.ProfileViewBasic

/**
 * A publication card laid out like `DocumentCover`: one surface in the
 * publication's colors, when they're legible, read top to bottom as name,
 * description, who writes it and who subscribes, then the subscribe button on
 * the left and the app it's on on the right. Only the logo and name open the
 * publication, leaving the rest free for other actions.
 */
export function PublicationCover({
  view,
  onPressCallback,
  onShareCallback,
  style,
  focusProps,
}: ssTypes.PublicApiProps & {
  view: PublicationView
  style?: StyleProp<ViewStyle>
  /** In a gallery, makes the name the slide's focus target. */
  focusProps?: ItemFocusProps
}) {
  const {t: l} = useLingui()
  const appTheme = useTheme()
  const haptics = useHaptics()
  const publicationTheme = getLegiblePublicationTheme(view)
  const author = getPublicationAuthor(view)
  const provider = getAtmosphereProvider(view.providerId)
  const description = view.description?.trim()
  const label = view.title ? l`View ${view.title}` : l`View publication`

  /*
   * On the publication's color the controls use whichever theme reads on it.
   * A plain card follows the app's theme.
   */
  const themeName = publicationTheme
    ? isLightColor(publicationTheme.accentForeground)
      ? 'dark'
      : 'light'
    : appTheme.name
  const t = useTheme(themeName)
  const color = publicationTheme?.accentForeground ?? t.atoms.text.color
  const subtleColor = utils.alpha(color, 0.75)

  const linkProps = {
    to: view.uri,
    shouldProxy: true,
    // The name is the publication's own, not a claim about where it links.
    disableMismatchWarning: true,
    label,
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

  return (
    <ThemeProvider theme={themeName}>
      <View
        testID="publicationCover"
        style={[
          a.w_full,
          a.gap_sm,
          a.p_lg,
          a.overflow_hidden,
          a.rounded_lg,
          a.border,
          appTheme.atoms.bg_contrast_25,
          appTheme.atoms.border_contrast_low,
          publicationTheme && {
            backgroundColor: publicationTheme.accent,
            borderColor: publicationTheme.accent,
          },
          style,
        ]}>
        {/* Only a real logo earns a place. The letter placeholder adds nothing. */}
        {view.logo ? (
          <View style={[a.flex_row, a.pb_sm]}>
            <Link
              {...linkProps}
              testID="publicationCoverIcon"
              style={a.rounded_sm}>
              <PublicationIcon view={view} size={32} />
            </Link>
          </View>
        ) : undefined}
        <Link
          {...linkProps}
          testID="publicationCoverTitle"
          ref={focusProps?.focusRef}
          tabIndex={focusProps?.tabIndex}
          onFocus={focusProps?.onFocus}>
          <Text
            emoji
            numberOfLines={2}
            style={[a.text_xl, a.font_bold, a.leading_tight, {color}]}>
            {view.title}
          </Text>
        </Link>
        {description ? (
          <Text
            emoji
            numberOfLines={3}
            style={[a.text_sm, a.leading_snug, {color}]}>
            {description}
          </Text>
        ) : undefined}
        {author ? (
          <Author author={author} color={color} subtleColor={subtleColor} />
        ) : undefined}
        <Subscribers view={view} color={subtleColor} />
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.gap_sm,
            a.pt_xs,
            // At the bottom when stretched, as in a gallery.
            a.mt_auto,
          ]}>
          <SubscribeButton view={view} inverted />
          <AtmosphereCardMenu
            inline
            transparent
            type="publication"
            item={view}
            reportableTypes={[site.standard.publication.$type]}
            author={author}
          />
          {provider ? (
            <Text
              numberOfLines={1}
              style={[a.flex_shrink, a.ml_auto, a.text_sm, {color}]}>
              <Trans comment='The app a publication is on, e.g. "on Leaflet". The app name includes its icon.'>
                on{' '}
                <AppName app={provider} color={color}>
                  {provider.name}
                </AppName>
              </Trans>
            </Text>
          ) : (
            /*
             * Without a known app to name, say what this is, so the card
             * isn't mistaken for an article.
             */
            <View
              testID="publicationCoverLabel"
              style={[a.flex_row, a.align_center, a.gap_xs, a.ml_auto]}>
              <PublicationLabelIcon size="sm" style={{color}} />
              <Text style={[a.text_sm, a.font_semi_bold, {color}]}>
                <Trans comment="Label in the corner of a publication card when the app it is published on is not known. A publication is a blog or newsletter.">
                  Publication
                </Trans>
              </Text>
            </View>
          )}
        </View>
      </View>
    </ThemeProvider>
  )
}

/** The publication's owner: avatar, name and handle, opening their profile. */
function Author({
  author,
  color,
  subtleColor,
}: {
  author: Profile
  color: string
  subtleColor: string
}) {
  const {t: l} = useLingui()
  const onAuthorPress = useCardAuthorPress()
  const moderationOpts = useModerationOpts()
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
          testID="publicationCoverAuthor"
          to={makeProfileLink(author)}
          onPress={() => onAuthorPress(author.did)}
          label={l`View profile of ${handle}`}
          accessibilityHint=""
          emoji
          style={[a.text_md, a.font_bold, a.leading_snug, {color}]}>
          {name}
        </InlineLinkText>
        {author.displayName ? ` ${handle}` : undefined}
      </Text>
    </View>
  )
}
