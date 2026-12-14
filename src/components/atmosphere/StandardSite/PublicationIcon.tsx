import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {getPublicationTheme} from '#/components/atmosphere/StandardSite/utils'
import {MediaInsetBorder} from '#/components/MediaInsetBorder'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/** Below this size, the standard corner radius and initial look too big. */
const SMALL_SIZE = 28

/**
 * The publication's logo. Without one, its author's avatar squared off to
 * match, then the first letter of its name.
 *
 * On Android, an avatar that should be blurred falls back to a round default
 * avatar, which is fine for this rare case.
 */
export function PublicationIcon({
  view,
  size,
  author,
}: {
  view: app.bsky.embed.external.ViewArticlePublication
  size: number
  /** The publication's owner, see `getPublicationAuthor`. */
  author?: app.bsky.actor.defs.ProfileViewBasic
  interacted?: boolean
}) {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const theme = getPublicationTheme(view)
  const rounded = size < SMALL_SIZE ? a.rounded_xs : a.rounded_sm
  return view.logo ? (
    <View>
      <UserAvatar
        noBorder
        type="labeler"
        size={size}
        avatar={view.logo}
        extraAviStyle={rounded}
      />
      <MediaInsetBorder opaque style={[rounded]} />
    </View>
  ) : author?.avatar ? (
    <View>
      <UserAvatar
        type="user"
        shape="square"
        noBorder
        size={size}
        avatar={author.avatar}
        extraAviStyle={rounded}
        moderation={
          moderationOpts
            ? moderateProfile(author, moderationOpts).ui('avatar')
            : undefined
        }
      />
      <MediaInsetBorder opaque style={[rounded]} />
    </View>
  ) : (
    <View
      style={[
        a.align_center,
        a.justify_center,
        rounded,
        {
          width: size,
          height: size,
          backgroundColor: theme?.accent ?? t.atoms.text.color,
        },
      ]}>
      <Text
        emoji
        style={[
          size < SMALL_SIZE ? a.text_xs : a.text_xl,
          a.font_bold,
          {color: theme?.accentForeground ?? t.atoms.text_inverted.color},
        ]}>
        {[...view.title][0] ?? ''}
      </Text>
      <MediaInsetBorder opaque style={[rounded]} />
    </View>
  )
}
