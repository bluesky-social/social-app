import {type StyleProp, View, type ViewStyle} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeProfileLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar, UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {getPublicationCardTheme} from '#/components/atmosphere/StandardSite/cardTheme'
import {
  getPublicationAuthor,
  SubscribeButton,
  useSubscriberDetails,
  useSubscriberProfiles,
} from '#/components/atmosphere/StandardSite/PublicationCard'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {isLightColor} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {type ItemFocusProps} from '#/components/Gallery'
import {Newspaper_Stroke2_Corner2_Rounded as PublicationLabelIcon} from '#/components/icons/Newspaper'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication
type Profile = app.bsky.actor.defs.ProfileViewBasic

const LOGO_SIZE = 40
const FACE_SIZE = 18
/** Where each subscriber's face sits, by how many there are. */
const FACE_LAYOUTS: Record<number, {x: number; y: number}[]> = {
  2: [
    {x: 0, y: 0},
    {x: 15, y: 0},
  ],
  3: [
    {x: 0, y: 0},
    {x: 18, y: 0},
    {x: 9, y: 15},
  ],
}

/**
 * A publication card laid out like `DocumentCover`, but quieter: one surface
 * in the publication's colors, when they're legible. The logo, when there is
 * one, sits beside the name and the line saying who writes it and how many
 * subscribe, with a cluster of subscribers' faces in the corner. The
 * description runs the card's width below, then the app it's on bottom left
 * and the subscribe button and menu bottom right, as on article cards. Only
 * the logo and name open the publication.
 */
export function PublicationCover({
  view,
  onPressCallback,
  onShareCallback,
  style,
  focusProps,
  edgeToEdge = false,
}: ssTypes.PublicApiProps & {
  view: PublicationView
  style?: StyleProp<ViewStyle>
  /** Full width with square corners, for an edge-to-edge feed. */
  edgeToEdge?: boolean
  /** In a gallery, makes the name the slide's focus target. */
  focusProps?: ItemFocusProps
}) {
  const {t: l} = useLingui()
  const appTheme = useTheme()
  const haptics = useHaptics()
  const publicationTheme = getPublicationCardTheme(view)
  const author = getPublicationAuthor(view)
  const provider = getAtmosphereProvider(view.providerId)
  const description = view.description?.trim()
  const subscriberDetails = useSubscriberDetails(view)
  const subscribers = useSubscriberProfiles(view, 3)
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
  /*
   * Three steps of the one text color, so the name leads, the description
   * follows and the counts and labels sit back.
   */
  const bodyColor = utils.alpha(color, 0.85)
  const subtleColor = utils.alpha(color, 0.65)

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
          !edgeToEdge && [a.rounded_lg, a.border],
          appTheme.atoms.bg_contrast_25,
          appTheme.atoms.border_contrast_low,
          publicationTheme && {
            backgroundColor: publicationTheme.accent,
            borderColor: publicationTheme.accent,
          },
          style,
        ]}>
        <View style={[a.flex_row, a.align_center, a.gap_md]}>
          {/* Only a real logo earns a place. The letter placeholder adds nothing. */}
          {view.logo ? (
            <Link
              {...linkProps}
              testID="publicationCoverIcon"
              style={[a.self_start, a.rounded_sm]}>
              <PublicationIcon view={view} size={LOGO_SIZE} />
            </Link>
          ) : undefined}
          <View testID="publicationCoverText" style={[a.flex_1, a.gap_xs]}>
            <Link
              {...linkProps}
              testID="publicationCoverTitle"
              ref={focusProps?.focusRef}
              tabIndex={focusProps?.tabIndex}
              onFocus={focusProps?.onFocus}>
              <Text
                emoji
                numberOfLines={2}
                style={[a.text_lg, a.font_bold, a.leading_tight, {color}]}>
                {view.title}
              </Text>
            </Link>
            {author ? (
              <Author
                author={author}
                /* One image is enough beside the name. */
                showAvatar={!view.logo}
                details={subscriberDetails}
                color={color}
                subtleColor={subtleColor}
              />
            ) : subscriberDetails ? (
              <Text
                numberOfLines={1}
                style={[a.text_sm, a.leading_snug, {color: subtleColor}]}>
                {subscriberDetails}
              </Text>
            ) : undefined}
          </View>
          {/* One face alone would read as a second logo. */}
          {subscribers.length > 1 ? (
            <View
              testID="publicationCoverSubscribers"
              accessible={false}
              pointerEvents="none"
              style={a.self_start}>
              <SubscriberFaces
                profiles={subscribers}
                borderColor={utils.alpha(color, 0.3)}
              />
            </View>
          ) : undefined}
        </View>
        {description ? (
          <Text
            emoji
            testID="publicationCoverDescription"
            numberOfLines={3}
            style={[a.text_sm, a.leading_snug, {color: bodyColor}]}>
            {description}
          </Text>
        ) : undefined}
        <View
          style={[
            a.flex_row,
            a.align_center,
            a.gap_sm,
            a.pt_xs,
            // At the bottom when stretched, as in a gallery.
            a.mt_auto,
          ]}>
          {/* The app it's on, or what it is, quieter than the name. */}
          <View style={[a.flex_1, a.flex_row, a.align_center]}>
            {provider ? (
              <View testID="publicationCoverApp">
                <AppName app={provider} color={subtleColor}>
                  {provider.name}
                </AppName>
              </View>
            ) : (
              /*
               * Without a known app to name, say what this is, so the card
               * isn't mistaken for an article.
               */
              <View
                testID="publicationCoverLabel"
                style={[a.flex_row, a.align_center, a.gap_xs]}>
                <PublicationLabelIcon size="sm" style={{color: subtleColor}} />
                <Text
                  style={[a.text_sm, a.font_semi_bold, {color: subtleColor}]}>
                  <Trans comment="Label in the corner of a publication card when the app it is published on is not known. A publication is a blog or newsletter.">
                    Publication
                  </Trans>
                </Text>
              </View>
            )}
          </View>
          <SubscribeButton
            view={view}
            inverted
            /*
             * On the publication's color the button swaps its two colors, so
             * it reads as the publication's own.
             */
            colors={
              publicationTheme && {
                background: publicationTheme.accentForeground,
                foreground: publicationTheme.accent,
              }
            }
          />
          <AtmosphereCardMenu
            inline
            transparent
            type="publication"
            item={view}
            reportableTypes={[site.standard.publication.$type]}
            author={author}
          />
        </View>
      </View>
    </ThemeProvider>
  )
}

/**
 * The publication's owner, opening their profile, then how many subscribe,
 * e.g. “Riley · 31 subscribers”.
 */
function Author({
  author,
  showAvatar,
  details,
  color,
  subtleColor,
}: {
  author: Profile
  showAvatar: boolean
  /** Shown after the name. */
  details: string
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
      {showAvatar ? (
        <PreviewableUserAvatar
          type="user"
          size={20}
          profile={author}
          moderation={moderation?.ui('avatar')}
          onBeforePress={() => onAuthorPress(author.did)}
        />
      ) : undefined}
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
          style={[a.text_sm, a.font_semi_bold, a.leading_snug, {color}]}>
          {name}
        </InlineLinkText>
        {details ? ` · ${details}` : undefined}
      </Text>
    </View>
  )
}

/**
 * Two or three subscribers' faces, all one size, side by side or stacked in
 * a triangle. Each has a hairline so a dark avatar shows on a dark card.
 */
function SubscriberFaces({
  profiles,
  borderColor,
}: {
  profiles: Profile[]
  borderColor: string
}) {
  const moderationOpts = useModerationOpts()
  const layout = FACE_LAYOUTS[profiles.length] ?? FACE_LAYOUTS[3]
  /* The hairline sits outside each face. */
  const outer = FACE_SIZE + 2
  const last = layout[layout.length - 1]

  return (
    <View
      style={{
        width: Math.max(...layout.map(face => face.x)) + outer,
        height: last.y + outer,
      }}>
      {layout.map((face, i) => (
        <View
          key={profiles[i].did}
          style={[
            a.absolute,
            a.rounded_full,
            a.border,
            {left: face.x, top: face.y, borderColor},
          ]}>
          <UserAvatar
            type="user"
            size={FACE_SIZE}
            avatar={profiles[i].avatar}
            moderation={
              moderationOpts
                ? moderateProfile(profiles[i], moderationOpts).ui('avatar')
                : undefined
            }
            hideLiveBadge
            noBorder
          />
        </View>
      ))}
    </View>
  )
}
