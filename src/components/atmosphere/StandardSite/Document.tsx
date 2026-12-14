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
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {LikeButton} from '#/components/atmosphere/LikeButton'
import {
  toSubscribableView,
  useAtmosphereLike,
} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {getLegiblePublicationTheme} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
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
      {((hasImage && (!!view.publisher || !!view.title)) ||
        !!view.description.trim()) && (
        <View style={[a.gap_sm, a.px_lg, a.pt_lg]}>
          {hasImage && view.publisher && (
            <View style={[a.pb_2xs]}>
              <PublicationHeader publication={view.publisher} author={author} />
            </View>
          )}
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
      <View style={[a.flex_row, a.align_center, a.gap_sm, a.px_lg, a.py_md]}>
        <LikeButton
          view={view}
          kind="recommend"
          testID="documentRecommend"
          leadingProfiles={recommenders?.actors}
        />
        <AtmosphereShareMenu item={view} />
        <View style={a.ml_auto}>
          <DocumentMenu view={view} author={author} />
        </View>
      </View>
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
}: {
  view: app.bsky.embed.external.ViewArticle
  author?: app.bsky.actor.defs.ProfileViewBasic
  includeSharing?: boolean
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
 * The publication on one line: its icon and name, which open the
 * publication, then the author's linked handle.
 */
function PublicationHeader({
  publication,
  author,
  theme,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  author?: app.bsky.actor.defs.ProfileViewBasic
  /** Validated publication colors, when on a publication-colored header. */
  theme?: ReturnType<typeof getLegiblePublicationTheme>
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const logPress = useLogContentPress()
  const onAuthorPress = useCardAuthorPress()
  const color = theme?.accentForeground
  const handle = author && sanitizeHandle(author.handle, '@')
  const publicationLabel = l({
    message: `Open publication: ${publication.title}`,
    comment:
      'Accessibility label for a link to the publication an article was published in. {title} is its name, written by its author.',
  })
  const publicationLink = (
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
        a.leading_snug,
        t.atoms.text,
        color && {color},
      ]}>
      {publication.title}
    </InlineLinkText>
  )
  const authorLink = author && handle && (
    <InlineLinkText
      testID="documentAuthor"
      to={makeProfileLink(author)}
      onPress={() => onAuthorPress(author.did)}
      label={l`View profile of ${handle}`}
      style={[
        a.text_sm,
        a.leading_snug,
        t.atoms.text_contrast_medium,
        color && {color},
      ]}>
      {handle}
    </InlineLinkText>
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <Link
        testID="documentPublicationIcon"
        to={publication.uri}
        shouldProxy
        onPress={() => logPress('publication')}
        label={publicationLabel}
        accessibilityHint=""
        style={[a.flex_shrink_0, a.rounded_xs]}>
        <PublicationIcon view={publication} size={20} />
      </Link>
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
        {authorLink ? (
          <Trans comment="The publication an article is from, then its author, e.g. “Field Notes by @alice.com”. The publication name links to its website and the handle to the author’s profile.">
            {publicationLink} by {authorLink}
          </Trans>
        ) : (
          publicationLink
        )}
      </Text>
    </View>
  )
}
