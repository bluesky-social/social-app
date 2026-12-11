import {useState} from 'react'
import {type StyleProp, StyleSheet, View, type ViewStyle} from 'react-native'
import {Image} from 'expo-image'
import {LinearGradient} from 'expo-linear-gradient'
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
import {ActionChips} from '#/components/atmosphere/ActionChips'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {useImageMainColor} from '#/components/atmosphere/edgeColor'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {
  getLogoCardTheme,
  getPublicationCardTheme,
} from '#/components/atmosphere/StandardSite/cardTheme'
import {
  type LatestDocument,
  useLatestPublicationDocuments,
} from '#/components/atmosphere/StandardSite/latestDocuments'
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
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as OutboundIcon} from '#/components/icons/SquareArrowTopRight'
import {InlineLinkText, Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app, site} from '#/lexicons'

type PublicationView = app.bsky.embed.external.ViewArticlePublication
type Profile = app.bsky.actor.defs.ProfileViewBasic

const MARK_SIZE = 32
const FACE_SIZE = 18
/** The card's least height, so a short publication still reads as a cover. */
const MIN_HEIGHT = 176
/** The logo ghosted in the top right corner, larger than the card's top half. */
const WATERMARK = {size: 200, offset: -20, radius: 36, opacity: 0.22}
/**
 * A faint white light along the top, fading out down the card, so a flat
 * fill reads with some depth. Faint enough to keep text contrast.
 */
const SHEEN = {opacity: 0.18, reach: 0.75}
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
 * A publication card built like an article cover: a field of the
 * publication's color with its logo ghosted in the corner, who writes it and
 * how many subscribe along the top, then the name large and low, the
 * description, and the app it's on beside the subscribe button and menu.
 * The color is the publisher's when it's legible, else the logo's, else a
 * dark slate, so the card always fills. Only the name opens the publication.
 */
export function PublicationCover({
  view,
  onPressCallback,
  onShareCallback,
  style,
  focusProps,
  edgeToEdge = false,
  showLatestArticles = false,
}: ssTypes.PublicApiProps & {
  view: PublicationView
  style?: StyleProp<ViewStyle>
  /** Full width with square corners, for an edge-to-edge feed. */
  edgeToEdge?: boolean
  /**
   * Lists the publication's newest articles, read from its author's PDS. Off
   * by default, so a card in a post embed doesn't make those requests.
   */
  showLatestArticles?: boolean
  /** In a gallery, makes the name the slide's focus target. */
  focusProps?: ItemFocusProps
}) {
  const {t: l} = useLingui()
  const haptics = useHaptics()
  const publicationTheme = getPublicationCardTheme(view)
  /* Only needed when the publisher set no colors that read. */
  // Read once the ghosted logo has loaded; see `useImageMainColor`.
  const [logoLoaded, setLogoLoaded] = useState(false)
  const logoColor = useImageMainColor(
    publicationTheme ? undefined : view.logo,
    {enabled: logoLoaded},
  )
  const logoTheme = logoColor ? getLogoCardTheme(logoColor) : undefined
  const slate = useTheme('dark').atoms.bg_contrast_25.backgroundColor
  const author = getPublicationAuthor(view)
  const provider = getAtmosphereProvider(view.providerId)
  /* Blank lines would spend one of the description's two lines on nothing. */
  const description = view.description?.trim().replace(/\s*\n+\s*/g, ' ')
  const subscriberDetails = useSubscriberDetails(view)
  const subscribers = useSubscriberProfiles(view, 3)
  const label = view.title ? l`View ${view.title}` : l`View publication`
  const latest = useLatestPublicationDocuments(view, showLatestArticles)

  const fill = publicationTheme?.accent ?? logoTheme?.accent ?? slate
  /* The slate is dark enough for white text. */
  const color =
    publicationTheme?.accentForeground ??
    logoTheme?.accentForeground ??
    '#ffffff'
  /* The controls use whichever theme reads on the card's color. */
  const themeName = isLightColor(color) ? 'dark' : 'light'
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
          a.overflow_hidden,
          !edgeToEdge && [a.rounded_lg, a.border],
          {backgroundColor: fill, borderColor: fill},
          style,
        ]}>
        {view.logo ? (
          <View
            testID="publicationCoverWatermark"
            pointerEvents="none"
            accessible={false}
            importantForAccessibility="no-hide-descendants"
            style={[
              a.absolute,
              {
                top: WATERMARK.offset,
                right: WATERMARK.offset,
                width: WATERMARK.size,
                height: WATERMARK.size,
              },
            ]}>
            <View
              style={[
                a.absolute,
                a.inset_0,
                a.overflow_hidden,
                {
                  borderRadius: WATERMARK.radius,
                  opacity: WATERMARK.opacity,
                  mixBlendMode: 'luminosity',
                },
              ]}>
              <Image
                source={view.logo}
                contentFit="cover"
                accessible={false}
                accessibilityIgnoresInvertColors
                onLoad={() => setLogoLoaded(true)}
                style={[a.absolute, a.inset_0]}
              />
            </View>
            {/*
             * Fades the logo's left and bottom edges into the card, so only
             * its top right corner shows. Its other two edges are off the
             * card.
             */}
            <LinearGradient
              colors={[fill, utils.alpha(fill, 0)]}
              locations={[0, 0.65]}
              start={{x: 0, y: 0}}
              end={{x: 1, y: 0}}
              style={[a.absolute, a.inset_0]}
            />
            <LinearGradient
              colors={[utils.alpha(fill, 0), fill]}
              locations={[0.35, 1]}
              style={[a.absolute, a.inset_0]}
            />
          </View>
        ) : undefined}
        <LinearGradient
          testID="publicationCoverSheen"
          pointerEvents="none"
          colors={[
            'rgba(255, 255, 255, ' + SHEEN.opacity + ')',
            'rgba(255, 255, 255, 0)',
          ]}
          locations={[0, SHEEN.reach]}
          style={[a.absolute, a.inset_0]}
        />
        <View style={[a.flex_grow, a.gap_sm, a.p_lg, {minHeight: MIN_HEIGHT}]}>
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <View testID="publicationCoverText" style={a.flex_1}>
              {author ? (
                <Author
                  author={author}
                  details={subscriberDetails}
                  color={color}
                  subtleColor={subtleColor}
                />
              ) : (
                <View style={[a.flex_row, a.align_center, a.gap_sm]}>
                  {view.logo ? (
                    <View testID="publicationCoverIcon">
                      <PublicationIcon view={view} size={MARK_SIZE} />
                    </View>
                  ) : undefined}
                  {subscriberDetails ? (
                    <Text
                      numberOfLines={1}
                      style={[
                        a.flex_shrink,
                        a.text_sm,
                        a.leading_snug,
                        {color: subtleColor},
                      ]}>
                      {subscriberDetails}
                    </Text>
                  ) : undefined}
                </View>
              )}
            </View>
            {/* One face alone would read as a second avatar. */}
            {subscribers.length > 1 ? (
              <View
                testID="publicationCoverSubscribers"
                accessible={false}
                pointerEvents="none">
                <SubscriberFaces
                  profiles={subscribers}
                  borderColor={utils.alpha(color, 0.3)}
                />
              </View>
            ) : undefined}
          </View>
          {/* Pushes the name down, so it sits low as on an article cover. */}
          <View style={a.flex_1} />
          <Link
            {...linkProps}
            testID="publicationCoverTitle"
            ref={focusProps?.focusRef}
            tabIndex={focusProps?.tabIndex}
            onFocus={focusProps?.onFocus}>
            <Text
              emoji
              numberOfLines={3}
              style={[a.text_3xl, a.font_bold, a.leading_tight, {color}]}>
              {view.title}
            </Text>
          </Link>
          {description ? (
            <Text
              emoji
              testID="publicationCoverDescription"
              numberOfLines={2}
              style={[a.text_sm, a.leading_snug, {color: bodyColor}]}>
              {description}
            </Text>
          ) : undefined}
          {latest.length ? (
            <LatestArticles
              documents={latest}
              color={color}
              subtleColor={subtleColor}
            />
          ) : undefined}
          <View style={[a.flex_row, a.align_center, a.gap_sm, a.pt_xs]}>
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
                  <PublicationLabelIcon
                    size="sm"
                    style={{color: subtleColor}}
                  />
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
              size="tiny"
              /*
               * The button swaps the card's two colors, so it reads as the
               * publication's own.
               */
              colors={{background: color, foreground: fill}}
            />
            {/* A chip in the same colors as Subscribe, beside it. */}
            <ActionChips color={fill} backgroundColor={color}>
              <AtmosphereCardMenu
                inline
                type="publication"
                item={view}
                reportableTypes={[site.standard.publication.$type]}
                author={author}
              />
            </ActionChips>
          </View>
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
  details,
  color,
  subtleColor,
}: {
  author: Profile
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
      <PreviewableUserAvatar
        type="user"
        size={MARK_SIZE}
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

/**
 * The publication's newest articles, one line each with its date, split by
 * hairlines in the card's text color. Each leads with an outbound-link icon
 * and opens the article on the publication's site when the record says where
 * it lives.
 */
function LatestArticles({
  documents,
  color,
  subtleColor,
}: {
  documents: LatestDocument[]
  color: string
  subtleColor: string
}) {
  const {i18n} = useLingui()
  const thisYear = new Date().getFullYear()
  return (
    <View testID="publicationCoverLatest" style={a.w_full}>
      {documents.map((doc, index) => {
        const date = new Date(doc.publishedAt)
        const row = (
          <View
            style={[
              a.w_full,
              a.flex_row,
              a.align_center,
              a.gap_sm,
              {paddingVertical: 5},
              index > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: utils.alpha(color, 0.2),
              },
            ]}>
            {/* Only on rows that open the article. */}
            {doc.url ? <OutboundIcon size="sm" fill={subtleColor} /> : null}
            <Text
              emoji
              numberOfLines={1}
              style={[
                a.flex_1,
                a.text_sm,
                a.font_semi_bold,
                a.leading_snug,
                {color},
              ]}>
              {doc.title}
            </Text>
            <Text style={[a.text_xs, {color: subtleColor}]}>
              {i18n.date(date, {
                month: 'short',
                day: 'numeric',
                year: date.getFullYear() === thisYear ? undefined : 'numeric',
              })}
            </Text>
          </View>
        )
        return doc.url ? (
          <Link
            key={doc.uri}
            to={doc.url}
            shouldProxy
            label={doc.title}
            accessibilityHint=""
            style={a.w_full}>
            {row}
          </Link>
        ) : (
          <View key={doc.uri} style={a.w_full}>
            {row}
          </View>
        )
      })}
    </View>
  )
}
