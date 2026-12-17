import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {moderateProfile} from '@bsky/sdk/moderation'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useSession} from '#/state/session'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, ThemeProvider, useBreakpoints, useTheme, utils} from '#/alf'
import {contrastRatio} from '#/alf/util/colorGeneration'
import * as ActionButton from '#/components/atmosphere/ActionButton'
import {ActionRowAppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {
  CardBackgroundTint,
  useCardBackgroundColor,
} from '#/components/atmosphere/CardBackgroundTint'
import {getProfileBanner} from '#/components/atmosphere/content'
import {
  toSubscribableView,
  useAtmosphereLike,
  useAtmosphereLikeCount,
} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {isActorHidden} from '#/components/atmosphere/moderation'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {usePublicationSubscribeMenuItem} from '#/components/atmosphere/StandardSite/usePublicationSubscribeMenuItem'
import {
  getPublicationAuthor,
  getPublicationCardTheme,
} from '#/components/atmosphere/StandardSite/utils'
import {useCardHover} from '#/components/atmosphere/useCardHover'
import {AvatarStack} from '#/components/AvatarStack'
import * as Gallery from '#/components/Gallery'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {Link} from '#/components/Link'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication
type CardTheme = NonNullable<ReturnType<typeof getPublicationCardTheme>>

const ICON_SIZE = 56
const COMPACT_ICON_SIZE = 40
/** Profile banners are 3:1. */
const BANNER_ASPECT_RATIO = 3

/**
 * A publication card for the Atmosphere screens: its author's banner, then its
 * icon, name, domain and description, then a subscribe button, its
 * subscribers and a menu. The whole card opens the publication.
 */
export function PublicationCard({
  view,
  variant = 'default',
  themed = false,
  forceMobileLayout = false,
  preview,
  onPressCallback,
  onShareCallback,
  style,
  focusProps,
}: ssTypes.PreviewProps &
  ssTypes.PublicApiProps & {
    view: PublicationView
    /**
     * `compact` is a single row: the icon, name, author and subscriber count,
     * then the menu and subscribe button.
     */
    variant?: 'default' | 'compact'
    /**
     * Uses the publication's own colors, if it has a full, legible set.
     * Opt-in, since not every publication's colors suit a card.
     */
    themed?: boolean
    /**
     * Lays the card out as on a phone, for narrow cards on bigger screens,
     * e.g. in a carousel. The subscribers get their own line, or in `compact`,
     * subscribing moves into the menu.
     */
    forceMobileLayout?: boolean
    style?: StyleProp<ViewStyle>
    /** In a gallery, makes the card's link the slide's focus target. */
    focusProps?: Gallery.ItemFocusProps
  }) {
  const lightTheme = useTheme('light')
  const darkTheme = useTheme('dark')
  const cardTheme = themed ? getPublicationCardTheme(view) : undefined
  /*
   * A themed card takes whichever app theme's text reads best on its
   * background, so the parts it doesn't color, like the menu, fit in.
   */
  const themeName = cardTheme
    ? (contrastRatio(cardTheme.background, lightTheme.atoms.text.color) ?? 0) >
      (contrastRatio(cardTheme.background, darkTheme.atoms.text.color) ?? 0)
      ? 'light'
      : 'dark'
    : undefined
  const card = (
    <Card
      view={view}
      variant={variant}
      cardTheme={cardTheme}
      forceMobileLayout={forceMobileLayout}
      preview={preview}
      onPressCallback={onPressCallback}
      onShareCallback={onShareCallback}
      style={style}
      focusProps={focusProps}
    />
  )

  return themeName ? (
    <ThemeProvider theme={themeName}>{card}</ThemeProvider>
  ) : (
    card
  )
}

function Card({
  view,
  variant,
  cardTheme,
  forceMobileLayout,
  preview,
  onPressCallback,
  onShareCallback,
  style,
  focusProps,
}: ssTypes.PreviewProps &
  ssTypes.PublicApiProps & {
    view: PublicationView
    variant: 'default' | 'compact'
    cardTheme?: CardTheme
    forceMobileLayout: boolean
    style?: StyleProp<ViewStyle>
    focusProps?: Gallery.ItemFocusProps
  }) {
  const t = useTheme()
  const {t: l} = useLingui()
  const haptics = useHaptics()
  const moderationOpts = useModerationOpts()
  const author = getPublicationAuthor(view)
  const subscribers = useSubscribers(view)
  const domain = toNiceDomain(view.uri)
  const {gtMobile} = useBreakpoints()
  // Subscribers join the actions on a wide card, and get their own line on a narrow one.
  const wide = gtMobile && !forceMobileLayout
  const {hovered, hoverProps} = useCardHover()
  const cursorStyle = Gallery.useItemCursorStyle()
  const cardBackgroundColor = useCardBackgroundColor()
  const colors = cardTheme
    ? {
        background: cardTheme.background,
        border: utils.alpha(cardTheme.foreground, hovered ? 0.3 : 0.15),
        text: cardTheme.foreground,
        subtle: utils.alpha(cardTheme.foreground, 0.65),
      }
    : {
        // Rings the subscribers' avatars.
        background: cardBackgroundColor,
        border: (hovered
          ? t.atoms.border_contrast_medium
          : t.atoms.border_contrast_low
        ).borderColor,
        text: t.atoms.text.color,
        subtle: t.atoms.text_contrast_medium.color,
      }
  // Leaves out a banner moderation blurs, or can't check yet.
  const banner =
    author &&
    moderationOpts &&
    !moderateProfile(author, moderationOpts).ui('banner').blur
      ? getProfileBanner(author)
      : undefined
  // The card is one link, so its label carries the text a screen reader would otherwise skip.
  const label = [
    view.title ? l`View ${view.title}` : l`View publication`,
    domain,
    view.description?.trim(),
    subscribers.summary,
  ]
    .filter(Boolean)
    .join(', ')
  const linkProps = {
    testID: 'publicationLink',
    ref: focusProps?.focusRef,
    tabIndex: focusProps?.tabIndex,
    to: view.uri,
    shouldProxy: true,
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
    onFocus: focusProps?.onFocus,
  }
  const cardStyle = [
    a.w_full,
    a.overflow_hidden,
    a.rounded_lg,
    a.border,
    cardTheme ? {backgroundColor: cardTheme.background} : t.atoms.bg,
    {borderColor: colors.border},
    preview && a.pointer_events_none,
  ]

  if (variant === 'compact') {
    const handle = author && sanitizeHandle(author.handle, '@')
    const byline = [
      handle &&
        l({
          message: `by ${handle}`,
          comment:
            'Under the name of a publication: who writes it, e.g. “by @alice.com”.',
        }),
      subscribers.summary,
    ]
      .filter(Boolean)
      .join(' · ')

    return (
      <View
        testID="publicationCard"
        {...hoverProps}
        style={[cardStyle, a.flex_row, a.align_center, style]}>
        {!cardTheme && <CardBackgroundTint />}
        <Link
          {...linkProps}
          style={[
            a.flex_1,
            a.flex_row,
            a.align_center,
            a.justify_start,
            a.gap_md,
            a.py_md,
            a.pl_lg,
            cursorStyle,
          ]}>
          <PublicationIcon
            view={view}
            size={COMPACT_ICON_SIZE}
            author={author}
          />
          <View style={[a.flex_1, a.gap_2xs]}>
            <Text
              testID="publicationTitle"
              emoji
              numberOfLines={1}
              style={[
                a.text_md,
                a.font_bold,
                a.leading_snug,
                {color: colors.text},
              ]}>
              {view.title}
            </Text>
            {!!byline && (
              <Text
                testID="publicationByline"
                numberOfLines={1}
                style={[a.text_sm, a.leading_snug, {color: colors.subtle}]}>
                {byline}
              </Text>
            )}
          </View>
        </Link>
        {!preview && (
          <View
            style={[a.flex_row, a.align_center, a.gap_sm, a.pl_sm, a.pr_lg]}>
            <PublicationMenu
              view={view}
              author={author}
              includeSubscribe={!wide}
            />
            {wide && <SubscribeButton view={view} cardTheme={cardTheme} />}
          </View>
        )}
      </View>
    )
  }

  return (
    <View testID="publicationCard" {...hoverProps} style={[cardStyle, style]}>
      {/* A themed card keeps its publication's background as is. */}
      {!cardTheme && <CardBackgroundTint />}
      <Link
        {...linkProps}
        // Fills a stretched card, as in a gallery, so the actions sit at the bottom.
        style={[
          a.flex_grow,
          a.flex_col,
          a.align_stretch,
          a.justify_start,
          cursorStyle,
        ]}>
        {!!banner && (
          <View
            testID="publicationBanner"
            style={[
              a.w_full,
              a.border_b,
              t.atoms.bg_contrast_25,
              {aspectRatio: BANNER_ASPECT_RATIO, borderColor: colors.border},
            ]}>
            <Image
              source={{uri: banner}}
              contentFit="cover"
              accessibilityIgnoresInvertColors
              loading="lazy"
              style={[a.w_full, a.h_full]}
            />
          </View>
        )}

        <View style={[a.gap_md, a.px_lg, a.pt_lg, preview && a.pb_lg]}>
          <View style={[a.flex_row, a.align_center, a.gap_md]}>
            <PublicationIcon view={view} size={ICON_SIZE} author={author} />
            <View style={[a.flex_1, a.gap_2xs]}>
              <Text
                testID="publicationTitle"
                emoji
                numberOfLines={2}
                style={[
                  a.text_xl,
                  a.font_bold,
                  a.leading_tight,
                  {color: colors.text},
                ]}>
                {view.title}
              </Text>
              <Text
                testID="publicationDomain"
                numberOfLines={1}
                style={[a.text_sm, a.leading_snug, {color: colors.subtle}]}>
                {domain}
              </Text>
            </View>
          </View>
          {!!view.description?.trim() && (
            <Text
              emoji
              numberOfLines={3}
              style={[a.text_sm, a.leading_snug, {color: colors.text}]}>
              {view.description}
            </Text>
          )}
          {(preview || !wide) && (
            <Subscribers
              {...subscribers}
              color={colors.subtle}
              ringColor={colors.background}
            />
          )}
        </View>

        {!preview && (
          <ActionButton.RowSpacer style={[a.p_lg, a.pt_md, a.mt_auto]} />
        )}
      </Link>
      {!preview && (
        <ActionButton.Row style={[a.p_lg, a.pt_md, a.gap_sm]}>
          <SubscribeButton view={view} cardTheme={cardTheme} />
          {/* Passes taps through to the card's link. */}
          <View pointerEvents="none" style={[a.flex_1]}>
            {wide && (
              <Subscribers
                {...subscribers}
                color={colors.subtle}
                ringColor={colors.background}
              />
            )}
          </View>
          <ActionRowAppName
            providerId={view.providerId}
            color={colors.subtle}
          />
          <PublicationMenu view={view} author={author} />
        </ActionButton.Row>
      )}
    </View>
  )
}

/** The card menu, optionally with subscribing for cards without the button. */
function PublicationMenu({
  view,
  author,
  includeSubscribe = false,
}: {
  view: PublicationView
  author?: app.bsky.actor.defs.ProfileViewBasic
  includeSubscribe?: boolean
}) {
  const subscribe = usePublicationSubscribeMenuItem(
    includeSubscribe ? view : undefined,
  )

  return (
    <AtmosphereCardMenu
      inline
      variant="ghost"
      type="publication"
      item={view}
      reportableTypes={[site.standard.publication.$type]}
      author={author}>
      {subscribe && (
        <Menu.Item
          testID="publicationSubscribeMenuItem"
          label={subscribe.label}
          onPress={subscribe.onPress}>
          <Menu.ItemText>{subscribe.label}</Menu.ItemText>
          <Menu.ItemIcon icon={subscribe.icon} position="right" />
        </Menu.Item>
      )}
    </AtmosphereCardMenu>
  )
}

/**
 * Up to three subscribers to show, preferring people the viewer follows, and
 * the total and how many of them the viewer follows, e.g. "31 subscribers · 2
 * you follow".
 */
function useSubscribers(view: PublicationView) {
  const {t: l, i18n} = useLingui()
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

  const summary = [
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

  return {profiles, summary}
}

/** The subscribers' avatars and summary, from `useSubscribers`. */
function Subscribers({
  profiles,
  summary,
  color,
  ringColor,
}: ReturnType<typeof useSubscribers> & {
  color: string
  /** The card's background, to ring each avatar. */
  ringColor: string
}) {
  if (!summary && !profiles.length) return null

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      {profiles.length > 0 && (
        <View accessible={false} pointerEvents="none">
          <AvatarStack
            profiles={profiles}
            size={20}
            overlap={6}
            backgroundColor={ringColor}
          />
        </View>
      )}
      <Text
        numberOfLines={1}
        style={[a.flex_1, a.text_sm, a.leading_snug, {color}]}>
        {summary}
      </Text>
    </View>
  )
}

/**
 * Subscribes to the publication, or undoes it. Hidden when there's no
 * publication record to subscribe to, or the viewer's subscription is
 * unknown, since subscribing then could create a duplicate.
 */
function SubscribeButton({
  view,
  cardTheme,
}: {
  view: PublicationView
  /** Colors the button with the publication's accent. */
  cardTheme?: CardTheme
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
      colors={
        cardTheme && {
          color: cardTheme.accentForeground,
          backgroundColor: cardTheme.accent,
        }
      }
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
