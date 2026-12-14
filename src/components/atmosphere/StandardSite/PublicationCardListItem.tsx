import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeHandle} from '#/lib/strings/handles'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {
  toSubscribableView,
  useAtmosphereLikeCount,
} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {
  LIST_ITEM_IMAGE_SIZE,
  ListItemDetails,
  ListItemLayout,
  useListItemDetailsStyle,
} from '#/components/atmosphere/ListItem'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {getPublicationAuthor} from '#/components/atmosphere/StandardSite/PublicationCard'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import type * as ssTypes from '#/components/atmosphere/StandardSite/types'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {InlineLinkText, Link} from '#/components/Link'
import {type app, site} from '#/lexicons'

/**
 * A publication in a list: its icon and name, author, subscriber count and
 * app, and the options menu, with sharing.
 */
export function PublicationCardListItem({
  view,
  onPressCallback,
}: Pick<ssTypes.PublicApiProps, 'onPressCallback'> & {
  view: app.bsky.embed.external.ViewArticlePublication
}) {
  const {t: l, i18n} = useLingui()
  const t = useTheme()
  const style = useListItemDetailsStyle()
  const onAuthorPress = useCardAuthorPress()
  const subscriberCount = useAtmosphereLikeCount(
    toSubscribableView(view),
    'subscribe',
  )
  const author = getPublicationAuthor(view)
  const handle = author && sanitizeHandle(author.handle, '@')
  const provider = getAtmosphereProvider(view.providerId)
  const linkProps = {
    to: view.uri,
    shouldProxy: true,
    // The name is the publication's own, not a claim about where it links.
    disableMismatchWarning: true,
    label: view.title ? l`View ${view.title}` : l`View publication`,
    accessibilityHint: '',
    onPress: () => onPressCallback?.(),
  }

  return (
    <ListItemLayout
      testID="publicationListItem"
      thumbnail={
        <Link
          {...linkProps}
          testID="publicationListItemIcon"
          style={a.rounded_sm}>
          <PublicationIcon view={view} size={LIST_ITEM_IMAGE_SIZE} />
        </Link>
      }
      title={
        <InlineLinkText
          {...linkProps}
          testID="publicationListItemTitle"
          emoji
          numberOfLines={1}
          style={[a.text_md, a.font_bold, a.leading_snug, t.atoms.text]}>
          {view.title}
        </InlineLinkText>
      }
      details={
        <ListItemDetails
          partsText={[
            author && handle && (
              <Trans
                key="author"
                comment='Under the name of a publication: who writes it, e.g. "by @alice.com". The handle links to their profile.'>
                by{' '}
                <InlineLinkText
                  testID="publicationListItemAuthor"
                  to={makeProfileLink(author)}
                  onPress={() => onAuthorPress(author.did)}
                  label={l`View profile of ${handle}`}
                  style={style}>
                  {handle}
                </InlineLinkText>
              </Trans>
            ),
            subscriberCount > 0 &&
              l({
                message: plural(subscriberCount, {
                  one: `${formatCount(i18n, subscriberCount)} subscriber`,
                  other: `${formatCount(i18n, subscriberCount)} subscribers`,
                }),
                comment: 'Number of people subscribed to a publication.',
              }),
            provider && (
              <Trans
                key="app"
                comment='The app a publication is on, e.g. "on Leaflet". The app name includes its icon.'>
                on{' '}
                <AppName app={provider} size="xs">
                  {provider.name}
                </AppName>
              </Trans>
            ),
          ]}
        />
      }
      action={
        <AtmosphereCardMenu
          inline
          includeSharing
          type="publication"
          item={view}
          reportableTypes={[site.standard.publication.$type]}
          author={author}
        />
      }
    />
  )
}
