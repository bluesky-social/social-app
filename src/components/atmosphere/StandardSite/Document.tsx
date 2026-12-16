import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {CARD_ASPECT_RATIO} from '#/lib/constants'
import {useHaptics} from '#/lib/haptics'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import * as ActionButton from '#/components/atmosphere/ActionButton'
import {ActionRowAppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {CardBackgroundTint} from '#/components/atmosphere/CardBackgroundTint'
import {
  getAssociatedProfile,
  getProfileBanner,
  getProfileName,
} from '#/components/atmosphere/content'
import {LikeButton} from '#/components/atmosphere/LikeButton'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {usePublicationSubscribeMenuItem} from '#/components/atmosphere/StandardSite/usePublicationSubscribeMenuItem'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/utils'
import {useInteractionState} from '#/components/hooks/useInteractionState'
import {Link} from '#/components/Link'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

const ACTION_ROW_PADDING = [a.px_lg, a.py_md]
const COMPACT_ACTION_ROW_PADDING = [a.px_lg, a.pt_sm, a.pb_md]
const THUMBNAIL_SIZE = 96
/** A banner standing in for an article's image is half its height. */
const BANNER_ASPECT_RATIO = CARD_ASPECT_RATIO * 2
/** How much the card's background washes out a banner, so it reads as decoration. */
const BANNER_OVERLAY_OPACITY = 0.6

/**
 * People the viewer follows who recommended the document within the same
 * stretch of timeline, shown ahead of `knownLikers`.
 */
export type DocumentRecommenders = {
  /** The ones to show, with moderated actors left out. Never empty. */
  actors: app.bsky.actor.defs.ProfileViewBasic[]
  /** Every one, including moderated actors. */
  actorCount: number
}

type DocumentProps = ssTypes.PublicApiProps & {
  view: app.bsky.embed.external.ViewArticle
  /**
   * `compact` leaves out the description and shows only the article's own
   * image, as a thumbnail beside the title.
   */
  variant?: 'default' | 'compact'
  /** Shown ahead of the view's `knownLikers`. */
  recommenders?: DocumentRecommenders
  /** Without a publication, shows the author's avatar and name in its place. */
  enableAuthorBylineFallback?: boolean
  style?: StyleProp<ViewStyle>
}

/**
 * An article card: a full-width image, its own or its author's banner, then
 * its byline, title and description. The whole card opens the article.
 */
export function Document({
  view,
  variant = 'default',
  recommenders,
  enableAuthorBylineFallback = false,
  onPressCallback,
  onShareCallback,
  style,
}: DocumentProps) {
  const {t: l} = useLingui()
  const t = useTheme()
  // Darkens the author's banner the same way in every theme.
  const darkTheme = useTheme('dark')
  const haptics = useHaptics()
  const moderationOpts = useModerationOpts()
  // The border is on the card around the link, so the link reports its hover.
  const {
    state: hovered,
    onIn: onHoverIn,
    onOut: onHoverOut,
  } = useInteractionState()
  const borderColor = hovered
    ? t.atoms.border_contrast_medium
    : t.atoms.border_contrast_low
  const author = getAssociatedProfile(view.associatedProfiles)
  /*
   * Without an image of its own, an article uses its author's banner, unless
   * moderation blurs it or can't check it yet.
   */
  const banner =
    !view.image &&
    author &&
    moderationOpts &&
    !moderateProfile(author, moderationOpts).ui('banner').blur
      ? getProfileBanner(author)
      : undefined
  const image = view.image ?? banner
  const compact = variant === 'compact'
  const hasImage = !compact && !!image
  const thumbnail = compact ? view.image : undefined
  /*
   * A document's publisher may not list its own associated records, but the
   * document's include the publication.
   */
  const publicationAuthor =
    view.publisher &&
    (getPublicationAuthor(view.publisher) ?? getPublicationAuthor(view))
  const bylineAuthor = enableAuthorBylineFallback ? author : undefined
  const handle = author && sanitizeHandle(author.handle, '@')
  // The card is one link, so its label carries the text a screen reader would otherwise skip.
  const label = [
    view.title || l`Open link to ${toNiceDomain(view.uri)}`,
    view.publisher
      ? handle
        ? l({
            message: `${view.publisher.title} by ${handle}`,
            comment:
              'Screen reader text for the publication an article is from, then its author, e.g. “Field Notes by @alice.com”.',
          })
        : view.publisher.title
      : bylineAuthor && getProfileName(bylineAuthor, moderationOpts),
    view.description.trim(),
  ]
    .filter(Boolean)
    .join(', ')

  return (
    <View
      testID="document"
      style={[
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        borderColor,
        style,
      ]}>
      <CardBackgroundTint />
      <Link
        testID="documentLink"
        onHoverIn={onHoverIn}
        onHoverOut={onHoverOut}
        to={view.uri}
        shouldProxy
        label={label}
        accessibilityHint=""
        onPress={() => {
          haptics.tap()
          onPressCallback?.()
        }}
        onLongPress={
          IS_NATIVE
            ? () => {
                haptics.longPress()
                onShareCallback?.()
                void shareUrl(view.uri)
              }
            : undefined
        }
        style={compact ? a.flex_row : [a.flex_col, a.align_stretch]}>
        <View style={compact && a.flex_1}>
          {hasImage && (
            <View
              testID="documentImage"
              style={[
                a.w_full,
                banner ? {aspectRatio: BANNER_ASPECT_RATIO} : a.aspect_card,
                a.border_b,
                t.atoms.bg_contrast_25,
                borderColor,
              ]}>
              <Image
                source={{uri: image}}
                contentFit="cover"
                accessibilityIgnoresInvertColors
                loading="lazy"
                useAppleWebpCodec
                style={[a.w_full, a.h_full]}
              />
              {banner && (
                <View
                  style={[
                    a.absolute,
                    a.inset_0,
                    {
                      backgroundColor: darkTheme.palette.contrast_25,
                      opacity: BANNER_OVERLAY_OPACITY,
                    },
                  ]}
                />
              )}
            </View>
          )}
          {(!!view.publisher ||
            !!bylineAuthor ||
            !!view.title ||
            !!view.description.trim()) && (
            <View
              style={
                compact
                  ? [a.gap_xs, a.px_lg, a.pt_md]
                  : [a.gap_sm, a.px_lg, a.pt_lg]
              }>
              {view.publisher ? (
                <PublicationHeader
                  publication={view.publisher}
                  publicationAuthor={publicationAuthor}
                  author={author}
                />
              ) : (
                bylineAuthor && <AuthorHeader author={bylineAuthor} />
              )}
              {!!view.title && (
                <Text
                  testID="documentTitle"
                  emoji
                  numberOfLines={compact ? 2 : 3}
                  style={[
                    compact
                      ? [a.text_md, a.leading_snug]
                      : [a.text_2xl, a.leading_tight],
                    a.font_bold,
                    t.atoms.text,
                  ]}>
                  {view.title}
                </Text>
              )}
              {!compact && !!view.description.trim() && (
                <Text
                  emoji
                  numberOfLines={3}
                  style={[
                    a.text_sm,
                    a.leading_snug,
                    t.atoms.text_contrast_high,
                  ]}>
                  {view.description}
                </Text>
              )}
            </View>
          )}
          <ActionButton.RowSpacer
            style={compact ? COMPACT_ACTION_ROW_PADDING : ACTION_ROW_PADDING}
          />
        </View>
        {!!thumbnail && (
          <View
            testID="documentThumbnail"
            style={[
              a.mt_md,
              a.mr_md,
              a.mb_md,
              a.rounded_md,
              a.overflow_hidden,
              t.atoms.bg_contrast_25,
              {width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE},
            ]}>
            <Image
              source={{uri: thumbnail}}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              loading="lazy"
              useAppleWebpCodec
              style={[a.w_full, a.h_full]}
            />
          </View>
        )}
      </Link>
      <ActionButton.Row
        style={compact ? COMPACT_ACTION_ROW_PADDING : ACTION_ROW_PADDING}>
        <LikeButton
          view={view}
          kind="recommend"
          testID="documentRecommend"
          leadingProfiles={recommenders?.actors}
        />
        <AtmosphereShareMenu item={view} />
        {compact ? (
          // Beside the share button when there's a thumbnail, to stay clear of it.
          <View style={!thumbnail && a.ml_auto}>
            <DocumentMenu view={view} author={author} />
          </View>
        ) : (
          <View style={[a.ml_auto, a.flex_row, a.align_center, a.gap_sm]}>
            <ActionRowAppName providerId={view.providerId} />
            <DocumentMenu view={view} author={author} />
          </View>
        )}
      </ActionButton.Row>
    </View>
  )
}

/**
 * The card menu, plus subscribing to and unsubscribing from the article's
 * publication when the viewer's subscription state is known.
 */
function DocumentMenu({
  view,
  author,
}: {
  view: app.bsky.embed.external.ViewArticle
  author?: app.bsky.actor.defs.ProfileViewBasic
}) {
  const subscribe = usePublicationSubscribeMenuItem(view.publisher)

  return (
    <AtmosphereCardMenu
      inline
      type="article"
      item={view}
      reportableTypes={[site.standard.document.$type]}
      author={author}
      variant="ghost">
      {subscribe && (
        <Menu.Item
          testID="documentSubscribe"
          label={subscribe.label}
          onPress={subscribe.onPress}>
          <Menu.ItemText>{subscribe.label}</Menu.ItemText>
          <Menu.ItemIcon icon={subscribe.icon} position="right" />
        </Menu.Item>
      )}
    </AtmosphereCardMenu>
  )
}

/** The publication on one line: its icon and name, then the author's handle. */
function PublicationHeader({
  publication,
  publicationAuthor,
  author,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  /** Owns the publication, for its icon when it has no logo. */
  publicationAuthor?: app.bsky.actor.defs.ProfileViewBasic
  /** Wrote the document. */
  author?: app.bsky.actor.defs.ProfileViewBasic
}) {
  const t = useTheme()
  const handle = author && sanitizeHandle(author.handle, '@')
  const name = (
    <Text
      testID="documentPublication"
      emoji
      style={[a.text_sm, a.font_bold, a.leading_snug, t.atoms.text]}>
      {publication.title}
    </Text>
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <PublicationIcon
        view={publication}
        size={20}
        author={publicationAuthor}
      />
      <Text
        emoji
        numberOfLines={1}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.leading_snug,
          t.atoms.text_contrast_medium,
        ]}>
        {handle ? (
          <Trans comment="The publication an article is from, then its author, e.g. “Field Notes by @alice.com”.">
            {name} by <Text testID="documentAuthor">{handle}</Text>
          </Trans>
        ) : (
          name
        )}
      </Text>
    </View>
  )
}

/** Without a publication, the author on one line: avatar and name. */
function AuthorHeader({
  author,
}: {
  author: app.bsky.actor.defs.ProfileViewBasic
}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(author, moderationOpts)
    : undefined
  const name = getProfileName(author, moderationOpts)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <UserAvatar
        type="user"
        size={20}
        avatar={author.avatar}
        moderation={moderation?.ui('avatar')}
      />
      <Text
        testID="documentAuthorName"
        emoji
        numberOfLines={1}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.font_bold,
          a.leading_snug,
          t.atoms.text,
        ]}>
        {name}
      </Text>
    </View>
  )
}
