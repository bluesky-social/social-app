import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeProfileLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {KnownLikers} from '#/components/atmosphere/Likes/KnownLikers'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {
  toSubscribableView,
  useAtmosphereLike,
  useAtmosphereLiked,
} from '#/components/atmosphere/Likes/useAtmosphereLike'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {getLegiblePublicationTheme} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {CheckThick_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {InlineLinkText, Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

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
  /** `compact` uses the generated header even when the article has an image. */
  variant?: 'default' | 'compact'
  /** Shown ahead of the view's `knownLikers`. */
  recommenders?: DocumentRecommenders
  style?: StyleProp<ViewStyle>
}

/**
 * An article card with a full-width image or a publication-colored title
 * header. Only the image and title open the article, leaving publication,
 * profile and recommendation actions independent.
 */
export function Document({
  view,
  variant = 'default',
  recommenders,
  onPressCallback,
  onShareCallback,
  style,
}: DocumentProps) {
  const {t: l} = useLingui()
  const t = useTheme()
  const haptics = useHaptics()
  const author = getAssociatedProfile(view.associatedProfiles)
  const label = view.title || l`Open link to ${toNiceDomain(view.uri)}`
  const hasImage = variant !== 'compact' && !!view.image
  const headerTheme =
    view.publisher && getLegiblePublicationTheme(view.publisher)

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

  return (
    <View
      testID="document"
      style={[
        a.w_full,
        a.overflow_hidden,
        a.rounded_lg,
        a.border,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        style,
      ]}>
      {hasImage ? (
        <Link
          {...linkProps}
          testID="documentImage"
          label={label}
          style={[a.w_full, a.aspect_card, t.atoms.bg_contrast_25]}>
          <Image
            source={{uri: view.image}}
            contentFit="cover"
            accessibilityIgnoresInvertColors
            loading="lazy"
            useAppleWebpCodec
            style={[a.w_full, a.h_full]}
          />
          <MediaInsetBorder style={[a.rounded_0]} />
        </Link>
      ) : (
        <View
          testID="documentGeneratedHeader"
          style={[
            a.p_lg,
            t.scheme === 'light'
              ? t.atoms.bg_contrast_50
              : t.atoms.bg_contrast_25,
            headerTheme && {backgroundColor: headerTheme.accent},
            {gap: 48},
          ]}>
          {view.publisher && (
            <PublicationHeader
              publication={view.publisher}
              author={author}
              theme={headerTheme}
            />
          )}
          {!!view.title && (
            <InlineLinkText
              {...linkProps}
              testID="documentTitle"
              label={label}
              emoji
              numberOfLines={3}
              style={[
                a.text_2xl,
                a.font_bold,
                a.leading_tight,
                t.atoms.text,
                headerTheme && {color: headerTheme.accentForeground},
              ]}>
              {view.title}
            </InlineLinkText>
          )}
        </View>
      )}
      {((hasImage && !!view.title) || !!view.description.trim()) && (
        <View style={[a.gap_sm, a.px_lg, a.pt_lg]}>
          {hasImage && !!view.title && (
            <InlineLinkText
              {...linkProps}
              testID="documentTitle"
              label={label}
              emoji
              numberOfLines={3}
              style={[a.text_xl, a.font_bold, a.leading_tight, t.atoms.text]}>
              {view.title}
            </InlineLinkText>
          )}
          {!!view.description.trim() && (
            <Text
              emoji
              numberOfLines={3}
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
              {view.description}
            </Text>
          )}
        </View>
      )}
      <View style={[a.flex_row, a.align_center, a.gap_lg, a.px_lg, a.py_sm]}>
        <View style={[a.flex_row, a.align_center, a.gap_sm]}>
          <LikeButton view={view} kind="recommend" testID="documentRecommend" />
          <KnownLikers view={view} leadingProfiles={recommenders?.actors} />
        </View>
        <AtmosphereShareMenu item={view} />
        <View style={a.ml_auto}>
          <DocumentMenu view={view} author={author} />
        </View>
      </View>
      {hasImage && view.publisher && (
        <View
          testID="documentPublicationBar"
          style={[
            a.mx_sm,
            a.mb_sm,
            a.p_sm,
            a.rounded_md,
            a.border,
            t.atoms.bg_contrast_25,
            t.atoms.border_contrast_low,
            headerTheme && {
              backgroundColor: headerTheme.accent,
              borderColor: headerTheme.accent,
            },
          ]}>
          <PublicationHeader
            publication={view.publisher}
            author={author}
            theme={headerTheme}
          />
        </View>
      )}
    </View>
  )
}

/**
 * The card menu, plus subscribing to and unsubscribing from the article's
 * publication when the viewer's subscription state is known.
 */
export function DocumentMenu({
  view,
  author,
  includeSharing,
  transparent,
}: {
  view: app.bsky.embed.external.ViewArticle
  author?: app.bsky.actor.defs.ProfileViewBasic
  includeSharing?: boolean
  /** For a trigger that sits on an image or a colored surface. */
  transparent?: boolean
}) {
  const {t: l} = useLingui()
  const publication = view.publisher
  const {canLike, isLiked, toggle} = useAtmosphereLike(
    publication ? toSubscribableView(publication) : {},
    'subscribe',
    'cardMenu',
    {subject: publication && {kind: 'subscribe', view: publication}},
  )
  const title = publication?.title.trim()

  let subscribeLabel: string
  if (isLiked) {
    subscribeLabel = title
      ? l({
          message: `Unsubscribe from ${title}`,
          comment:
            'Menu item on an article. {title} is the name of the publication it was published in.',
        })
      : l`Unsubscribe from publication`
  } else {
    subscribeLabel = title
      ? l({
          message: `Subscribe to ${title}`,
          comment:
            'Menu item on an article. {title} is the name of the publication it was published in.',
        })
      : l`Subscribe to publication`
  }

  return (
    <AtmosphereCardMenu
      inline
      transparent={transparent}
      type="article"
      item={view}
      reportableTypes={[site.standard.document.$type]}
      author={author}
      includeSharing={includeSharing}>
      {publication && canLike && (
        <Menu.Item
          testID="documentSubscribe"
          label={subscribeLabel}
          onPress={toggle}>
          <Menu.ItemText>{subscribeLabel}</Menu.ItemText>
          <Menu.ItemIcon icon={isLiked ? XIcon : PlusIcon} position="right" />
        </Menu.Item>
      )}
    </AtmosphereCardMenu>
  )
}

/**
 * The publication's icon and name, which opens the publication, and a byline
 * with the author's linked handle and the publication's app when known.
 */
function PublicationHeader({
  publication,
  author,
  theme,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  author?: app.bsky.actor.defs.ProfileViewBasic
  /** Validated publication colors for the header and its subscribed pill. */
  theme?: ReturnType<typeof getLegiblePublicationTheme>
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const logPress = useLogContentPress()
  const onAuthorPress = useCardAuthorPress()
  const color = theme?.accentForeground
  const handle = author && sanitizeHandle(author.handle, '@')
  const provider = getAtmosphereProvider(publication.providerId)
  const authorLink = author && handle && (
    <InlineLinkText
      testID="documentAuthor"
      to={makeProfileLink(author)}
      onPress={() => onAuthorPress(author.did)}
      label={l`View profile of ${handle}`}
      style={[
        a.text_xs,
        a.leading_tight,
        t.atoms.text_contrast_medium,
        color && {color},
      ]}>
      {handle}
    </InlineLinkText>
  )
  const appName = provider && (
    <AppName app={provider} color={color} size="xs">
      {provider.name}
    </AppName>
  )
  const publicationLabel = l({
    message: `Open publication: ${publication.title}`,
    comment:
      'Accessibility label for a link to the publication an article was published in. {title} is its name, written by its author.',
  })

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <Link
        testID="documentPublicationIcon"
        to={publication.uri}
        shouldProxy
        onPress={() => logPress('publication')}
        label={publicationLabel}
        accessibilityHint=""
        style={[a.flex_shrink_0, a.rounded_sm]}>
        <PublicationIcon view={publication} size={36} />
      </Link>
      <View style={[a.flex_1, a.gap_2xs, {minWidth: 0}]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <Text
            emoji
            numberOfLines={1}
            style={[
              a.flex_1,
              a.text_sm,
              a.leading_tight,
              t.atoms.text_contrast_medium,
              color && {color},
            ]}>
            <Trans comment="The publication an article is from. The publication name links to its website.">
              From:{' '}
              <InlineLinkText
                testID="documentPublication"
                to={publication.uri}
                shouldProxy
                onPress={() => logPress('publication')}
                disableMismatchWarning
                label={publicationLabel}
                emoji
                style={[
                  a.text_sm,
                  a.font_bold,
                  a.leading_tight,
                  t.atoms.text,
                  color && {color},
                ]}>
                {publication.title}
              </InlineLinkText>
            </Trans>
          </Text>
          <SubscribedPill publication={publication} theme={theme} />
        </View>
        {(authorLink || appName) && (
          <Text
            numberOfLines={1}
            style={[
              a.text_xs,
              a.leading_tight,
              t.atoms.text_contrast_medium,
              color && {color},
            ]}>
            {authorLink && appName ? (
              <Trans comment="Under the name of the publication an article was published in: the author's linked handle and the app, whose name includes its icon.">
                by {authorLink} on {appName}
              </Trans>
            ) : authorLink ? (
              <Trans comment="Under the name of the publication an article was published in. The handle links to the author's profile.">
                by {authorLink}
              </Trans>
            ) : (
              <Trans comment="The app a publication is on, e.g. on Leaflet. The app name includes its icon.">
                on {appName}
              </Trans>
            )}
          </Text>
        )}
      </View>
    </View>
  )
}

/** Marks a publication the viewer subscribes to, including optimistically. */
function SubscribedPill({
  publication,
  theme,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  /** The pill inverts the surrounding publication colors when available. */
  theme?: ReturnType<typeof getLegiblePublicationTheme>
}) {
  const t = useTheme()
  const isSubscribed = useAtmosphereLiked(
    toSubscribableView(publication),
    'subscribe',
  )
  if (!isSubscribed) return null

  return (
    <View
      testID="documentSubscribedPill"
      style={[
        a.flex_row,
        a.flex_shrink_0,
        a.align_center,
        a.gap_2xs,
        {paddingHorizontal: 6},
      ]}>
      {/*
       * The background extends past the text vertically without taking up
       * space, so the pill doesn't push the byline down.
       */}
      <View
        style={[
          a.absolute,
          a.rounded_xs,
          {top: -2, bottom: -2, left: 0, right: 0},
          {backgroundColor: theme?.accentForeground ?? t.palette.primary_100},
        ]}
      />
      {/* A View, unlike a bare icon, paints above the background on web. */}
      <View>
        <CheckIcon size="2xs" fill={theme?.accent ?? t.palette.primary_700} />
      </View>
      <Text
        style={[
          a.text_2xs,
          a.font_semi_bold,
          a.leading_tight,
          {color: theme?.accent ?? t.palette.primary_700},
        ]}>
        <Trans comment="Next to the name of a publication the viewer subscribes to">
          Subscribed
        </Trans>
      </Text>
    </View>
  )
}
