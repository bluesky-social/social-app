import {useState} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {useHaptics} from '#/lib/haptics'
import {shareUrl} from '#/lib/sharing'
import {atoms as a, ThemeProvider, useTheme, utils} from '#/alf'
import {useImageMainColor} from '#/components/atmosphere/edgeColor'
import {
  getLogoCardTheme,
  getPublicationCardTheme,
} from '#/components/atmosphere/StandardSite/cardTheme'
import {useLatestPublicationDocuments} from '#/components/atmosphere/StandardSite/latestDocuments'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/PublicationCard'
import {Backdrop} from '#/components/atmosphere/StandardSite/PublicationCover/Backdrop'
import {Footer} from '#/components/atmosphere/StandardSite/PublicationCover/Footer'
import {Header} from '#/components/atmosphere/StandardSite/PublicationCover/Header'
import {LatestArticles} from '#/components/atmosphere/StandardSite/PublicationCover/LatestArticles'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {isLightColor} from '#/components/atmosphere/StandardSite/utils'
import {type ItemFocusProps} from '#/components/Gallery'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {type app} from '#/lexicons'

/** The card's least height, so a short publication still reads as a cover. */
const MIN_HEIGHT = 176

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
  view: app.bsky.embed.external.ViewArticlePublication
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
  /* Blank lines would spend one of the description's two lines on nothing. */
  const description = view.description?.trim().replace(/\s*\n+\s*/g, ' ')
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
        <Backdrop
          logo={view.logo}
          fill={fill}
          onLogoLoad={() => setLogoLoaded(true)}
        />
        <View style={[a.flex_grow, a.gap_sm, a.p_lg, {minHeight: MIN_HEIGHT}]}>
          <Header
            view={view}
            author={author}
            color={color}
            subtleColor={subtleColor}
          />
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
          <Footer
            view={view}
            author={author}
            fill={fill}
            color={color}
            subtleColor={subtleColor}
          />
        </View>
      </View>
    </ThemeProvider>
  )
}
