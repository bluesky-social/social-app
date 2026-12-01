import {type StyleProp, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {makeProfileLink} from '#/lib/routes/links'
import {shareUrl} from '#/lib/sharing'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {AtmosphereCardMenu} from '#/screens/Atmosphere/components/AtmosphereCardMenu'
import {getAssociatedProfile} from '#/screens/Atmosphere/data/exploreData'
import {atoms as a, useTheme} from '#/alf'
import {AtmosphereFirstActionWelcomeDialog} from '#/components/atmosphere/AtmosphereFirstActionWelcomeDialog'
import {KnownLikers} from '#/components/atmosphere/KnownLikers'
import {LikeButton} from '#/components/atmosphere/LikeButton'
import {
  toSubscribableView,
  useAtmosphereLike,
  useAtmosphereLiked,
} from '#/components/atmosphere/likes'
import {MetaLine} from '#/components/atmosphere/MetaLine'
import {PublicationIcon} from '#/components/atmosphere/SiteStandard/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/SiteStandard/types'
import {CheckThick_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {InlineLinkText, Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

const THUMBNAIL_SIZE = 80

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
   * `default` shows the image full width above the title; `compact` shows it
   * as a thumbnail beside the title.
   */
  variant?: 'default' | 'compact'
  /** Shown ahead of the view's `knownLikers`. */
  recommenders?: DocumentRecommenders
  /** Leaves out the date and reading time. */
  hideMeta?: boolean
  style?: StyleProp<ViewStyle>
}

/**
 * An article card: its publication, image, title, details and description,
 * then a recommend button, known recommenders and a menu. Only the image and
 * title open the article, leaving the rest free for other actions.
 */
export function Document({
  view,
  variant = 'default',
  recommenders,
  hideMeta = false,
  onPressCallback,
  onShareCallback,
  style,
}: DocumentProps) {
  const ax = useAnalytics()
  const {t: l} = useLingui()
  const t = useTheme()
  const haptics = useHaptics()
  const author = getAssociatedProfile(view.associatedProfiles)
  const label = view.title || l`Open link to ${toNiceDomain(view.uri)}`

  const linkProps = {
    to: view.uri,
    shouldProxy: true,
    // Titles are the article's own, not a claim about where it links.
    disableMismatchWarning: true,
    accessibilityHint: '',
    onPress: () => {
      haptics.tap()
      onPressCallback?.('card')
      ax.metric('embed:standardSite:article:press', {url: view.uri})
    },
    onLongPress: IS_NATIVE
      ? () => {
          haptics.longPress()
          onShareCallback?.()
          void shareUrl(view.uri)
          ax.metric('embed:standardSite:article:longPress', {url: view.uri})
        }
      : undefined,
  }

  const image = view.image && (
    <Image
      source={{uri: view.image}}
      contentFit="cover"
      accessibilityIgnoresInvertColors
      loading="lazy"
      useAppleWebpCodec
      style={[a.w_full, a.h_full]}
    />
  )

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
      {view.publisher && (
        <PublicationHeader publication={view.publisher} author={author} />
      )}
      {variant === 'default' && image && (
        <Link
          {...linkProps}
          testID="documentImage"
          label={label}
          style={[a.w_full, a.aspect_card, t.atoms.bg_contrast_25]}>
          {image}
          <MediaInsetBorder style={[a.rounded_0]} />
        </Link>
      )}
      <View style={[a.flex_row, a.align_start, a.gap_md, a.px_md, a.pt_md]}>
        <View style={[a.flex_1, {gap: 6, minWidth: 0}]}>
          {!!view.title && (
            <InlineLinkText
              {...linkProps}
              testID="documentTitle"
              label={label}
              emoji
              numberOfLines={3}
              style={[a.text_lg, a.font_bold, a.leading_snug, t.atoms.text]}>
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
        {variant === 'compact' && image && (
          <Link
            {...linkProps}
            testID="documentImage"
            label={label}
            style={[
              a.flex_shrink_0,
              a.overflow_hidden,
              a.rounded_md,
              t.atoms.bg_contrast_25,
              {width: THUMBNAIL_SIZE, height: THUMBNAIL_SIZE},
            ]}>
            {image}
            <MediaInsetBorder />
          </Link>
        )}
      </View>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_xs,
          a.px_md,
          a.pb_sm,
          {paddingTop: 6},
        ]}>
        <LikeButton view={view} kind="recommend" testID="documentRecommend" />
        <KnownLikers view={view} leadingProfiles={recommenders?.actors} />
        {/*
         * Takes the spare width and sits against the menu, so a long line
         * truncates instead of pushing into it. Still spaces out the menu when
         * the line is hidden.
         */}
        <View style={[a.flex_1, a.align_end, a.px_xs, {minWidth: 0}]}>
          {!hideMeta && (
            <MetaLine
              date={view.createdAt}
              details={[
                !!view.readingTime &&
                  l({
                    message: plural(view.readingTime, {
                      one: '# min read',
                      other: '# min read',
                    }),
                    comment:
                      'How long it takes to read an article, in minutes, e.g. “5 min read”.',
                  }),
              ]}
            />
          )}
        </View>
        <DocumentMenu view={view} author={author} />
      </View>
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
  const {t: l} = useLingui()
  const publication = view.publisher
  const {canLike, isLiked, toggle, firstActionWelcomeDialogControl} =
    useAtmosphereLike(
      publication ? toSubscribableView(publication) : {},
      'subscribe',
      'cardMenu',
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
    <>
      <AtmosphereCardMenu
        inline
        type="article"
        item={view}
        reportableTypes={[site.standard.document.$type]}
        author={author}>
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
      {publication && (
        <AtmosphereFirstActionWelcomeDialog
          control={firstActionWelcomeDialogControl}
          subject={{kind: 'subscribe', view: publication}}
        />
      )}
    </>
  )
}

/**
 * The publication's icon and name, which opens the publication, and the
 * author's handle, which opens their profile.
 */
function PublicationHeader({
  publication,
  author,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
  author?: app.bsky.actor.defs.ProfileViewBasic
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const handle = author && sanitizeHandle(author.handle, '@')
  const publicationLabel = l({
    message: `Open publication: ${publication.title}`,
    comment:
      'Accessibility label for a link to the publication an article was published in. {title} is its name, written by its author.',
  })

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_sm,
        a.px_md,
        a.py_sm,
        t.atoms.bg_contrast_25,
      ]}>
      <Link
        testID="documentPublicationIcon"
        to={publication.uri}
        shouldProxy
        label={publicationLabel}
        accessibilityHint=""
        style={[a.rounded_sm]}>
        <PublicationIcon view={publication} size={32} />
      </Link>
      <View style={[a.flex_1, a.gap_2xs]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs]}>
          <InlineLinkText
            testID="documentPublication"
            to={publication.uri}
            shouldProxy
            disableMismatchWarning
            label={publicationLabel}
            emoji
            numberOfLines={1}
            style={[
              a.flex_shrink,
              a.text_xs,
              a.font_bold,
              a.leading_tight,
              t.atoms.text,
            ]}>
            {publication.title}
          </InlineLinkText>
          <SubscribedPill publication={publication} />
        </View>
        {author && handle && (
          <Text
            numberOfLines={1}
            style={[a.text_xs, a.leading_tight, t.atoms.text_contrast_medium]}>
            <Trans comment="Under the name of the publication an article was published in. The handle links to the author's profile.">
              by{' '}
              <InlineLinkText
                testID="documentAuthor"
                to={makeProfileLink(author)}
                label={l`View profile of ${handle}`}
                style={[
                  a.text_xs,
                  a.leading_tight,
                  t.atoms.text_contrast_medium,
                ]}>
                {handle}
              </InlineLinkText>
            </Trans>
          </Text>
        )}
      </View>
    </View>
  )
}

/** Marks a publication the viewer subscribes to, including optimistically. */
function SubscribedPill({
  publication,
}: {
  publication: app.bsky.embed.external.ViewArticlePublication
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
          {backgroundColor: t.palette.primary_100},
        ]}
      />
      {/* A View, unlike a bare icon, paints above the background on web. */}
      <View>
        <CheckIcon size="2xs" fill={t.palette.primary_700} />
      </View>
      <Text
        style={[
          a.text_2xs,
          a.font_semi_bold,
          a.leading_tight,
          {color: t.palette.primary_700},
        ]}>
        <Trans comment="Next to the name of a publication the viewer subscribes to">
          Subscribed
        </Trans>
      </Text>
    </View>
  )
}
