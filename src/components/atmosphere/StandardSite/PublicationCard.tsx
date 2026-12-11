import {type StyleProp, View, type ViewStyle} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeProfileLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useSession} from '#/state/session'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {CHIP_HEIGHT, CHIP_PADDING_X} from '#/components/atmosphere/ActionChips'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {
  toSubscribableView,
  useAtmosphereLike,
  useAtmosphereLikeCount,
} from '#/components/atmosphere/Likes/useAtmosphereLike'
import {isActorHidden} from '#/components/atmosphere/moderation'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {
  getLegiblePublicationTheme,
  isStandardSitePublicationUri,
} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {AvatarStack} from '#/components/AvatarStack'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {type ItemFocusProps} from '#/components/Gallery'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication
type Profile = app.bsky.actor.defs.ProfileViewBasic

const ICON_SIZE = 48

/**
 * A publication card for the Atmosphere screens: its icon, name, author and
 * app, description, subscribers, then a subscribe button and a menu. Only the
 * icon and name open the publication, leaving the rest free for other
 * actions.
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
    /** In a gallery, makes the icon link the slide's focus target. */
    focusProps?: ItemFocusProps
  }) {
  const t = useTheme()
  const {t: l} = useLingui()
  const haptics = useHaptics()
  const headerTheme = getLegiblePublicationTheme(view)
  const author = getPublicationAuthor(view)
  const label = view.title ? l`View ${view.title}` : l`View publication`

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
        <Link
          {...linkProps}
          testID="publicationIcon"
          ref={focusProps?.focusRef}
          tabIndex={focusProps?.tabIndex}
          onFocus={focusProps?.onFocus}
          style={[a.flex_shrink_0, a.rounded_sm]}>
          <PublicationIcon view={view} size={ICON_SIZE} />
        </Link>
        <View style={[a.flex_1, a.gap_2xs]}>
          <InlineLinkText
            {...linkProps}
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
          </InlineLinkText>
          <Byline
            view={view}
            author={author}
            color={headerTheme?.accentForeground}
          />
        </View>
      </View>

      <View style={[a.gap_sm, a.px_md, a.pt_md]}>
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

      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_sm,
          a.px_md,
          a.pt_md,
          a.pb_md,
          // At the bottom when stretched, as in a gallery.
          a.mt_auto,
        ]}>
        {!preview && <SubscribeButton view={view} />}
        {!preview && (
          <View style={a.ml_auto}>
            <AtmosphereCardMenu
              inline
              type="publication"
              item={view}
              reportableTypes={[site.standard.publication.$type]}
              author={author}
            />
          </View>
        )}
      </View>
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

/**
 * "by @handle on [icon] App". The handle opens the author's profile; the app
 * is the one the appview attributes the publication to.
 */
function Byline({
  view,
  author,
  color,
}: {
  view: PublicationView
  author?: Profile
  /** Foreground color when rendered on a publication-colored header. */
  color?: string
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const onAuthorPress = useCardAuthorPress()
  const provider = getAtmosphereProvider(view.providerId)
  const handle = author && sanitizeHandle(author.handle, '@')
  const textStyle = [
    a.text_sm,
    a.leading_snug,
    t.atoms.text_contrast_medium,
    color && {color},
  ]

  if (!author || !handle) {
    if (!provider) return null
    return (
      <Text numberOfLines={1} style={textStyle}>
        <Trans comment='The app a publication is on, e.g. "on Leaflet". The app name includes its icon.'>
          on{' '}
          <AppName app={provider} color={color}>
            {provider.name}
          </AppName>
        </Trans>
      </Text>
    )
  }

  const handleLink = (
    <InlineLinkText
      testID="publicationAuthor"
      to={makeProfileLink(author)}
      onPress={() => onAuthorPress(author.did)}
      label={l`View profile of ${handle}`}
      style={textStyle}>
      {handle}
    </InlineLinkText>
  )

  return (
    <Text numberOfLines={1} style={textStyle}>
      {provider ? (
        <Trans comment='Under the name of a publication: who writes it and the app it is on, e.g. "by @alice.com on Leaflet". The handle links to their profile, and the app name includes its icon.'>
          by {handleLink} on{' '}
          <AppName app={provider} color={color}>
            {provider.name}
          </AppName>
        </Trans>
      ) : (
        <Trans comment='Under the name of a publication: who writes it, e.g. "by @alice.com". The handle links to their profile.'>
          by {handleLink}
        </Trans>
      )}
    </Text>
  )
}

/**
 * Up to three subscribers' avatars, preferring people the viewer follows,
 * then the total and how many of them the viewer follows.
 */
export function Subscribers({
  view,
  color,
}: {
  view: PublicationView
  /** Text color when rendered on a publication-colored surface. */
  color?: string
}) {
  const t = useTheme()
  const details = useSubscriberDetails(view)

  const profiles = useSubscriberProfiles(view, 3)

  if (!details && !profiles.length) return null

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
          color && {color},
        ]}>
        {details}
      </Text>
    </View>
  )
}

/**
 * A few of a publication's subscribers to show as avatars, preferring people
 * the viewer follows. Leaves out the viewer and anyone they've hidden.
 */
export function useSubscriberProfiles(view: PublicationView, max: number) {
  const moderationOpts = useModerationOpts()
  const {currentAccount} = useSession()
  const known = view.viewer?.knownSubscribers ?? []
  return (known.length ? known : (view.subscribers ?? []))
    .filter(
      profile =>
        profile.did !== currentAccount?.did &&
        !!moderationOpts &&
        !isActorHidden(profile, moderationOpts),
    )
    .slice(0, max)
}

/**
 * How many people subscribe to a publication and how many of them the viewer
 * follows, e.g. “31 subscribers · 2 you follow”. Empty when nobody does.
 */
export function useSubscriberDetails(view: PublicationView) {
  const {t: l, i18n} = useLingui()
  const count = useAtmosphereLikeCount(toSubscribableView(view), 'subscribe')
  const knownCount = view.viewer?.knownSubscriberCount ?? 0

  return [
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
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Subscribes to the publication, or undoes it. Hidden when there's no
 * publication record to subscribe to, or the viewer's subscription is
 * unknown, since subscribing then could create a duplicate.
 */
export function SubscribeButton({
  view,
  inverted = false,
  colors,
  size = 'small',
}: {
  view: PublicationView
  /** `tiny` matches the action chips on a card. */
  size?: 'small' | 'tiny'
  /** For a button on an image or a colored surface, where it needs to stand out. */
  inverted?: boolean
  /**
   * The publication's own colors, for the button before the viewer has
   * subscribed. Once they have, it falls back to the quieter `inverted` look.
   */
  colors?: {background: string; foreground: string}
}) {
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
    <Button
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
      size={size}
      color={
        inverted
          ? isSubscribed
            ? 'secondary'
            : 'secondary_inverted'
          : isSubscribed
            ? 'primary_subtle'
            : 'secondary'
      }
      onPress={toggle}
      style={[
        /* The same height and padding as the action chips beside it. */
        size === 'tiny' && [
          a.gap_xs,
          {height: CHIP_HEIGHT, paddingHorizontal: CHIP_PADDING_X + 2},
        ],
        colors && !isSubscribed && {backgroundColor: colors.background},
      ]}>
      {colors && !isSubscribed ? (
        // `ButtonIcon` takes its color from the button's variant.
        <PlusIcon size="sm" fill={colors.foreground} />
      ) : (
        <ButtonIcon icon={isSubscribed ? CheckIcon : PlusIcon} />
      )}
      <ButtonText
        style={[
          size === 'tiny' && [a.text_sm, a.font_semi_bold],
          colors && !isSubscribed && {color: colors.foreground},
        ]}>
        {isSubscribed ? (
          <Trans comment="On a button, once the viewer has subscribed to a publication">
            Subscribed
          </Trans>
        ) : (
          <Trans comment="Button that subscribes to a publication">
            Subscribe
          </Trans>
        )}
      </ButtonText>
    </Button>
  )
}
