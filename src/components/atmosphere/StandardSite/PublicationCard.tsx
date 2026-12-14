import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {AtUri} from '@atproto/syntax'
import {moderateProfile, type ModerationUI} from '@bsky/sdk/moderation'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useSession} from '#/state/session'
import {formatCount} from '#/view/com/util/numeric/format'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import * as ActionButton from '#/components/atmosphere/ActionButton'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {
  toSubscribableView,
  useAtmosphereLike,
  useAtmosphereLikeCount,
} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {isActorHidden} from '#/components/atmosphere/moderation'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {
  getLegiblePublicationTheme,
  isStandardSitePublicationUri,
} from '#/components/atmosphere/StandardSite/utils'
import {AvatarStack} from '#/components/AvatarStack'
import {type ItemFocusProps} from '#/components/Gallery'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication
type Profile = app.bsky.actor.defs.ProfileViewBasic

const ICON_SIZE = 56
/** How much the theme background washes out the image behind the header. */
const BACKDROP_OVERLAY_OPACITY = 0.85
/*
 * Blurred once when the image is decoded (and by a CSS filter on web), not
 * live, so it costs nothing while scrolling. Native blurs in the image's own
 * pixels (iOS at half the radius, Android capped at 25 after downsampling),
 * so it needs a much bigger radius than web's CSS pixels to look similar.
 */
const BACKDROP_BLUR = IS_NATIVE ? 100 : 10
/** How far the blurred image extends past the header, so its edges stay opaque. */
const BACKDROP_BLEED = 20

/**
 * A publication card for the Atmosphere screens: its icon, name, author,
 * description and subscribers, then a subscribe button and a menu. The whole
 * card opens the publication.
 */
export function PublicationCard({
  view,
  preview,
  onPressCallback,
  onShareCallback,
  style,
  focusProps,
}: ssTypes.PreviewProps &
  ssTypes.PublicApiProps & {
    view: PublicationView
    style?: StyleProp<ViewStyle>
    /** In a gallery, makes the card's link the slide's focus target. */
    focusProps?: ItemFocusProps
  }) {
  const t = useTheme()
  const {t: l} = useLingui()
  const haptics = useHaptics()
  const headerTheme = getLegiblePublicationTheme(view)
  const author = getPublicationAuthor(view)
  const moderationOpts = useModerationOpts()
  const avatarModeration =
    author && moderationOpts
      ? moderateProfile(author, moderationOpts).ui('avatar')
      : undefined
  /*
   * An avatar moderation blurs stays out of the backdrop, and so does one
   * we can't moderate yet.
   */
  const backdrop =
    view.logo ??
    (avatarModeration && !avatarModeration.blur ? author?.avatar : undefined)

  return (
    <View
      testID="publicationCard"
      style={[
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        preview && a.pointer_events_none,
        style,
      ]}>
      <Link
        testID="publicationLink"
        ref={focusProps?.focusRef}
        tabIndex={focusProps?.tabIndex}
        to={view.uri}
        shouldProxy
        label={view.title ? l`View ${view.title}` : l`View publication`}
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
        onFocus={focusProps?.onFocus}
        // Fills a stretched card, as in a gallery, so the actions sit at the bottom.
        style={[a.flex_grow, a.flex_col, a.align_stretch, a.justify_start]}>
        <View
          testID="publicationHeader"
          style={[
            a.flex_row,
            a.align_center,
            a.gap_md,
            a.p_md,
            t.atoms.bg_contrast_25,
            headerTheme && {backgroundColor: headerTheme.accent},
          ]}>
          {!headerTheme && backdrop && <ImageBackdrop image={backdrop} />}
          {!view.logo && author?.avatar ? (
            <AuthorAvatar author={author} moderation={avatarModeration} />
          ) : (
            <PublicationIcon view={view} size={ICON_SIZE} />
          )}
          <View style={[a.flex_1, a.gap_2xs]}>
            <Text
              testID="publicationTitle"
              emoji
              numberOfLines={2}
              style={[
                a.text_lg,
                a.font_bold,
                a.leading_tight,
                t.atoms.text,
                headerTheme && {color: headerTheme.accentForeground},
              ]}>
              {view.title}
            </Text>
            <Byline author={author} color={headerTheme?.accentForeground} />
          </View>
        </View>

        <View style={[a.gap_sm, a.px_md, a.pt_md, preview && a.pb_md]}>
          {!!view.description?.trim() && (
            <Text
              emoji
              numberOfLines={3}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
              {view.description}
            </Text>
          )}
          <Subscribers view={view} />
        </View>

        {!preview && <ActionButton.RowSpacer style={[a.p_md, a.mt_auto]} />}
      </Link>
      {!preview && (
        <ActionButton.Row style={a.p_md}>
          <SubscribeButton view={view} />
          <View style={a.ml_auto}>
            <AtmosphereCardMenu
              inline
              variant="ghost"
              type="publication"
              item={view}
              reportableTypes={[site.standard.publication.$type]}
              author={author}
            />
          </View>
        </ActionButton.Row>
      )}
    </View>
  )
}

/**
 * Without publication colors, the header is the logo (or the author's avatar)
 * stretched and blurred to fill it, washed out with the theme background so
 * the text stays legible.
 */
function ImageBackdrop({image}: {image: string}) {
  const t = useTheme()

  return (
    <View
      style={[a.absolute, a.inset_0, a.overflow_hidden]}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <Image
        source={{uri: image}}
        contentFit="cover"
        blurRadius={BACKDROP_BLUR}
        accessibilityIgnoresInvertColors
        style={[a.absolute, {inset: -BACKDROP_BLEED}]}
      />
      <View
        style={[
          a.absolute,
          a.inset_0,
          t.atoms.bg,
          {opacity: BACKDROP_OVERLAY_OPACITY},
        ]}
      />
    </View>
  )
}

/**
 * Stands in for a publication without a logo, squared off to match one. On
 * Android, an avatar that should be blurred falls back to a round default
 * avatar, which is fine for this rare case.
 */
function AuthorAvatar({
  author,
  moderation,
}: {
  author: Profile
  moderation?: ModerationUI
}) {
  return (
    <View>
      <UserAvatar
        type="user"
        shape="square"
        noBorder
        size={ICON_SIZE}
        avatar={author.avatar}
        extraAviStyle={a.rounded_sm}
        moderation={moderation}
      />
      <MediaInsetBorder opaque style={a.rounded_sm} />
    </View>
  )
}

/** The publication's owner: the repo that holds its publication record. */
export function getPublicationAuthor(
  view: PublicationView,
): Profile | undefined {
  const publicationRef = view.associatedRefs?.find(isStandardSitePublicationUri)
  const authorDid = publicationRef && new AtUri(publicationRef.uri).host
  return authorDid
    ? view.associatedProfiles?.find(p => p.did === authorDid)
    : undefined
}

/** "by @handle". */
function Byline({
  author,
  color,
}: {
  author?: Profile
  /** Foreground color when rendered on a publication-colored header. */
  color?: string
}) {
  const t = useTheme()
  if (!author) return null
  const handle = sanitizeHandle(author.handle, '@')

  return (
    <Text
      testID="publicationAuthor"
      numberOfLines={1}
      style={[
        a.text_sm,
        a.leading_snug,
        t.atoms.text_contrast_medium,
        color && {color},
      ]}>
      <Trans comment='Under the name of a publication: who writes it, e.g. "by @alice.com".'>
        by {handle}
      </Trans>
    </Text>
  )
}

/**
 * Up to three subscribers' avatars, preferring people the viewer follows,
 * then the total and how many of them the viewer follows.
 */
function Subscribers({view}: {view: PublicationView}) {
  const {t: l, i18n} = useLingui()
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const {currentAccount} = useSession()
  const count = useAtmosphereLikeCount(toSubscribableView(view), 'subscribe')
  const knownCount = view.viewer?.knownSubscriberCount ?? 0

  const known = view.viewer?.knownSubscribers ?? []
  const profiles = (known.length ? known : (view.subscribers ?? []))
    .filter(
      profile =>
        profile.did !== currentAccount?.did &&
        !!moderationOpts &&
        !isActorHidden(profile, moderationOpts),
    )
    .slice(0, 3)

  if (!count && !profiles.length) return null

  const details = [
    count > 0 &&
      l({
        message: plural(count, {
          one: `${formatCount(i18n, count)} subscriber`,
          other: `${formatCount(i18n, count)} subscribers`,
        }),
        comment: 'Number of people subscribed to a publication.',
      }),
    knownCount > 0 &&
      l({
        message: plural(knownCount, {
          one: `${formatCount(i18n, knownCount)} you follow`,
          other: `${formatCount(i18n, knownCount)} you follow`,
        }),
        comment:
          'How many of a publication’s subscribers the viewer follows, after the number of subscribers, e.g. “31 subscribers · 2 you follow”.',
      }),
  ].filter(Boolean)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      {profiles.length > 0 && (
        <View accessible={false} pointerEvents="none">
          <AvatarStack profiles={profiles} size={20} overlap={6} />
        </View>
      )}
      <Text
        numberOfLines={1}
        style={[
          a.flex_1,
          a.text_sm,
          a.leading_snug,
          t.atoms.text_contrast_medium,
        ]}>
        {details.join(' · ')}
      </Text>
    </View>
  )
}

/**
 * Subscribes to the publication, or undoes it. Hidden when there's no
 * publication record to subscribe to, or the viewer's subscription is
 * unknown, since subscribing then could create a duplicate.
 */
function SubscribeButton({view}: {view: PublicationView}) {
  const {t: l} = useLingui()
  const {
    canLike,
    isLiked: isSubscribed,
    toggle,
  } = useAtmosphereLike(toSubscribableView(view), 'subscribe', 'card', {
    subject: {kind: 'subscribe', view},
  })

  if (!canLike) return null

  return (
    <ActionButton.Root
      testID="publicationSubscribe"
      label={
        isSubscribed
          ? l({
              message: 'Unsubscribe',
              comment: 'Button that unsubscribes from a publication',
            })
          : l({
              message: 'Subscribe',
              comment: 'Button that subscribes to a publication',
            })
      }
      active={isSubscribed}
      onPress={toggle}>
      <ActionButton.Icon icon={isSubscribed ? CheckIcon : PlusIcon} />
      <ActionButton.Text>
        {isSubscribed ? (
          <Trans comment="On a button, once the viewer has subscribed to a publication">
            Subscribed
          </Trans>
        ) : (
          <Trans comment="Button that subscribes to a publication">
            Subscribe
          </Trans>
        )}
      </ActionButton.Text>
    </ActionButton.Root>
  )
}
