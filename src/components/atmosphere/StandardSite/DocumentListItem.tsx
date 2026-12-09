import {View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeHandle} from '#/lib/strings/handles'
import {toNiceDomain} from '#/lib/strings/url-helpers'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {getAssociatedProfile} from '#/components/atmosphere/content'
import {
  LIST_ITEM_IMAGE_SIZE,
  ListItemLayout,
  useListItemDetailsStyle,
} from '#/components/atmosphere/ListItem'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {DocumentMenu} from '#/components/atmosphere/StandardSite/Document'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {getLegiblePublicationTheme} from '#/components/atmosphere/StandardSite/utils'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {InlineLinkText, Link} from '#/components/Link'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/**
 * An article in a list: its image, or its publication's icon on the
 * publication's color, then its title, publication, author and app, and the
 * options menu, with sharing.
 */
export function DocumentListItem({
  view,
  onPressCallback,
}: Pick<ssTypes.PublicApiProps, 'onPressCallback'> & {
  view: app.bsky.embed.external.ViewArticle
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const label = view.title || l`Open link to ${toNiceDomain(view.uri)}`
  const linkProps = {
    to: view.uri,
    shouldProxy: true,
    // Titles are the article's own, not a claim about where it links.
    disableMismatchWarning: true,
    label,
    accessibilityHint: '',
    onPress: () => onPressCallback?.(),
  }

  return (
    <ListItemLayout
      testID="documentListItem"
      thumbnail={
        <Link
          {...linkProps}
          testID="documentListItemImage"
          style={[a.rounded_sm, a.overflow_hidden]}>
          <Thumbnail view={view} />
        </Link>
      }
      title={
        <InlineLinkText
          {...linkProps}
          testID="documentListItemTitle"
          emoji
          numberOfLines={1}
          style={[a.text_md, a.font_bold, a.leading_snug, t.atoms.text]}>
          {view.title || toNiceDomain(view.uri)}
        </InlineLinkText>
      }
      details={<Details view={view} />}
      action={
        <DocumentMenu
          view={view}
          author={getAssociatedProfile(view.associatedProfiles)}
          includeSharing
        />
      }
    />
  )
}

function Thumbnail({view}: {view: app.bsky.embed.external.ViewArticle}) {
  const t = useTheme()
  const theme = view.publisher && getLegiblePublicationTheme(view.publisher)
  // Wide, like the image on the article's card.
  const size = {
    width: (LIST_ITEM_IMAGE_SIZE * 16) / 9,
    height: LIST_ITEM_IMAGE_SIZE,
  }

  if (view.image) {
    return (
      <View style={size}>
        <Image
          source={{uri: view.image}}
          contentFit="cover"
          accessibilityIgnoresInvertColors
          loading="lazy"
          style={[a.rounded_sm, size]}
        />
        <MediaInsetBorder style={a.rounded_sm} />
      </View>
    )
  }
  return (
    <View
      style={[
        a.align_center,
        a.justify_center,
        a.rounded_sm,
        t.atoms.bg_contrast_50,
        theme && {backgroundColor: theme.accent},
        size,
      ]}>
      {view.publisher && <PublicationIcon view={view.publisher} size={24} />}
    </View>
  )
}

/** "From: Publication by @handle on App", with whichever parts are known. */
function Details({view}: {view: app.bsky.embed.external.ViewArticle}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const style = useListItemDetailsStyle()
  const logPress = useLogContentPress()
  const onAuthorPress = useCardAuthorPress()
  const publication = view.publisher
  const author = getAssociatedProfile(view.associatedProfiles)
  const handle = author && sanitizeHandle(author.handle, '@')
  const provider = publication && getAtmosphereProvider(publication.providerId)

  const authorLink = author && handle && (
    <InlineLinkText
      testID="documentListItemAuthor"
      to={makeProfileLink(author)}
      onPress={() => onAuthorPress(author.did)}
      label={l`View profile of ${handle}`}
      style={style}>
      {handle}
    </InlineLinkText>
  )
  const appName = provider && (
    <AppName app={provider} size="xs">
      {provider.name}
    </AppName>
  )
  const byline =
    authorLink && appName ? (
      <Trans comment="Under the name of the publication an article was published in: the author's linked handle and the app, whose name includes its icon.">
        by {authorLink} on {appName}
      </Trans>
    ) : authorLink ? (
      <Trans comment="Under the name of the publication an article was published in. The handle links to the author's profile.">
        by {authorLink}
      </Trans>
    ) : appName ? (
      <Trans comment="The app a publication is on, e.g. on Leaflet. The app name includes its icon.">
        on {appName}
      </Trans>
    ) : undefined

  if (!publication && !byline) return null

  return (
    <Text emoji numberOfLines={1} style={style}>
      {publication && (
        <Trans comment="The publication an article is from. The publication name links to its website.">
          From:{' '}
          <InlineLinkText
            testID="documentListItemPublication"
            to={publication.uri}
            shouldProxy
            onPress={() => logPress('publication')}
            disableMismatchWarning
            label={l({
              message: `Open publication: ${publication.title}`,
              comment:
                'Accessibility label for a link to the publication an article was published in. {title} is its name, written by its author.',
            })}
            emoji
            style={[style, a.font_semi_bold, t.atoms.text]}>
            {publication.title}
          </InlineLinkText>
        </Trans>
      )}
      {publication && byline && ' '}
      {byline}
    </Text>
  )
}
