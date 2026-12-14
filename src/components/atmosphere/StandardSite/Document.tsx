import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import * as ActionButton from '#/components/atmosphere/ActionButton'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {
  getAssociatedProfile,
  getProfileName,
} from '#/components/atmosphere/content'
import {LikeButton} from '#/components/atmosphere/LikeButton'
import {
  toSubscribableView,
  useAtmosphereLike,
} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {
  getLegiblePublicationTheme,
  getPublicationAuthor,
} from '#/components/atmosphere/StandardSite/utils'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

const ACTION_ROW_PADDING = [a.px_lg, a.py_md]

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
  /** Without a publication, shows the author's avatar and name in its place. */
  enableAuthorBylineFallback?: boolean
  style?: StyleProp<ViewStyle>
}

/**
 * An article card with a full-width image or a publication-colored title
 * header. The whole card opens the article.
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
  const haptics = useHaptics()
  const moderationOpts = useModerationOpts()
  const author = getAssociatedProfile(view.associatedProfiles)
  const hasImage = variant !== 'compact' && !!view.image
  const headerTheme =
    view.publisher && getLegiblePublicationTheme(view.publisher)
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
        t.atoms.border_contrast_low,
        style,
      ]}>
      <Link
        testID="documentLink"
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
        style={[a.flex_col, a.align_stretch]}>
        {hasImage ? (
          <View
            testID="documentImage"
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
          </View>
        ) : (
          <View
            testID="documentGeneratedHeader"
            style={[
              a.p_lg,
              t.scheme === 'light'
                ? t.atoms.bg_contrast_50
                : t.atoms.bg_contrast_25,
              headerTheme && {backgroundColor: headerTheme.accent},
              {gap: 48, paddingBottom: 14},
            ]}>
            {view.publisher ? (
              <PublicationHeader
                publication={view.publisher}
                publicationAuthor={publicationAuthor}
                author={author}
                theme={headerTheme}
              />
            ) : (
              bylineAuthor && <AuthorHeader author={bylineAuthor} />
            )}
            {!!view.title && (
              <Text
                testID="documentTitle"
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
              </Text>
            )}
          </View>
        )}
        {((hasImage && (!!view.publisher || !!bylineAuthor || !!view.title)) ||
          !!view.description.trim()) && (
          <View style={[a.gap_sm, a.px_lg, a.pt_lg]}>
            {hasImage &&
              (view.publisher ? (
                <PublicationHeader
                  publication={view.publisher}
                  publicationAuthor={publicationAuthor}
                  author={author}
                />
              ) : (
                bylineAuthor && <AuthorHeader author={bylineAuthor} />
              ))}
            {hasImage && !!view.title && (
              <Text
                testID="documentTitle"
                emoji
                numberOfLines={3}
                style={[
                  a.text_2xl,
                  a.font_bold,
                  a.leading_tight,
                  t.atoms.text,
                ]}>
                {view.title}
              </Text>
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
        <ActionButton.RowSpacer style={ACTION_ROW_PADDING} />
      </Link>
      <ActionButton.Row style={ACTION_ROW_PADDING}>
        <LikeButton
          view={view}
          kind="recommend"
          testID="documentRecommend"
          leadingProfiles={recommenders?.actors}
        />
        <AtmosphereShareMenu item={view} />
        <View style={a.ml_auto}>
          <DocumentMenu view={view} author={author} variant="ghost" />
        </View>
      </ActionButton.Row>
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
  variant,
}: {
  view: app.bsky.embed.external.ViewArticle
  author?: app.bsky.actor.defs.ProfileViewBasic
  includeSharing?: boolean
  variant?: React.ComponentProps<typeof AtmosphereCardMenu>['variant']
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
      type="article"
      item={view}
      reportableTypes={[site.standard.document.$type]}
      author={author}
      includeSharing={includeSharing}
      variant={variant}>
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

/** The publication on one line: its icon and name, then the author's handle. */
function PublicationHeader({
  publication,
  publicationAuthor,
  author,
  theme,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  /** Owns the publication, for its icon when it has no logo. */
  publicationAuthor?: app.bsky.actor.defs.ProfileViewBasic
  /** Wrote the document. */
  author?: app.bsky.actor.defs.ProfileViewBasic
  /** Validated publication colors, when on a publication-colored header. */
  theme?: ReturnType<typeof getLegiblePublicationTheme>
}) {
  const t = useTheme()
  const color = theme?.accentForeground
  const handle = author && sanitizeHandle(author.handle, '@')
  const name = (
    <Text
      testID="documentPublication"
      emoji
      style={[
        a.text_sm,
        a.font_bold,
        a.leading_snug,
        t.atoms.text,
        color && {color},
      ]}>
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
          color && {color},
        ]}>
        {handle ? (
          <Trans comment="The publication an article is from, then its author, e.g. “Field Notes by @alice.com”.">
            {name} by{' '}
            <Text testID="documentAuthor" style={[color && {color}]}>
              {handle}
            </Text>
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
