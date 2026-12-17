import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {useLogContentPress} from '#/screens/Atmosphere/metrics/context'
import {atoms as a} from '#/alf'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/**
 * Who wrote the article and the publication it's in, each linked. Without an
 * author, the publication stands in for them.
 */
export function Byline({
  author,
  publication,
  publicationLabel,
  showPublicationIcon,
  color,
  subtleColor,
}: {
  author?: app.bsky.actor.defs.ProfileViewBasic
  publication?: app.bsky.embed.external.ViewArticlePublication
  publicationLabel: string
  /** Set when the publication has a logo the card doesn't already show in its corner. */
  showPublicationIcon: boolean
  color: string
  subtleColor: string
}) {
  const {t: l} = useLingui()
  const logPress = useLogContentPress()
  const onAuthorPress = useCardAuthorPress()
  const moderationOpts = useModerationOpts()

  const publicationLink = (bold: boolean) =>
    publication && (
      <InlineLinkText
        testID="documentCoverPublication"
        to={publication.uri}
        shouldProxy
        disableMismatchWarning
        onPress={() => logPress('publication')}
        label={publicationLabel}
        emoji
        style={[
          bold ? [a.text_md, a.font_bold] : a.text_sm,
          a.leading_snug,
          {color: bold ? color : subtleColor},
        ]}>
        {publication.title}
      </InlineLinkText>
    )

  if (!author) {
    if (!publication) return null
    return (
      <View style={[a.flex_row, a.align_center, a.gap_sm]}>
        {showPublicationIcon && (
          <PublicationIcon view={publication} size={24} />
        )}
        <Text numberOfLines={1} style={[a.flex_shrink, a.leading_snug]}>
          {publicationLink(true)}
        </Text>
      </View>
    )
  }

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
        size={24}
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
          testID="documentCoverAuthor"
          to={makeProfileLink(author)}
          onPress={() => onAuthorPress(author.did)}
          label={l`View profile of ${handle}`}
          accessibilityHint=""
          emoji
          style={[a.text_md, a.font_bold, a.leading_snug, {color}]}>
          {name}
        </InlineLinkText>
        {publication && (
          <Trans comment="After an article author's name: the publication the article was published in, e.g. “in Slow Web Quarterly”. The name links to the publication.">
            {' '}
            in {publicationLink(false)}
          </Trans>
        )}
      </Text>
    </View>
  )
}
