import {memo, useCallback} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {type ModerationDecision} from '@bsky/sdk/moderation'
import {useLingui} from '@lingui/react/macro'
import {useQueryClient} from '@tanstack/react-query'

import {makeProfileLink} from '#/lib/routes/links'
import {forceLTR} from '#/lib/strings/bidi'
import {NON_BREAKING_SPACE} from '#/lib/strings/constants'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {niceDate} from '#/lib/strings/time'
import {useProfileShadow} from '#/state/cache/profile-shadow'
import {unstableCacheProfileView} from '#/state/queries/profile'
import {atoms as a, useTheme, web} from '#/alf'
import {WebOnlyInlineLinkText} from '#/components/Link'
import {EditedIcon} from '#/components/Post/Edited'
import {PostTopic} from '#/components/Post/PostTopic'
import {ProfileBadges} from '#/components/ProfileBadges'
import {ProfileHoverCard} from '#/components/ProfileHoverCard'
import {Text} from '#/components/Typography'
import {Features, useAnalytics} from '#/analytics'
import {useActorStatus} from '#/features/liveNow'
import {type app} from '#/lexicons'
import {TimeElapsed} from './TimeElapsed'
import {PreviewableUserAvatar} from './UserAvatar'

interface PostMetaOpts {
  author: app.bsky.actor.defs.ProfileViewBasic
  moderation: ModerationDecision | undefined
  postHref: string
  postUri: string
  timestamp: string
  editedAt?: string
  topic?: string
  linkDisabled?: boolean
  showAvatar?: boolean
  avatarSize?: number
  onOpenAuthor?: () => void
  style?: StyleProp<ViewStyle>
}

let PostMeta = (opts: PostMetaOpts): React.ReactNode => {
  const t = useTheme()
  const {i18n, t: l} = useLingui()
  const ax = useAnalytics()
  const topic =
    opts.topic &&
    ax.features.enabled(Features.TopicsEnable) &&
    !opts.moderation?.ui('contentList').blur &&
    !opts.moderation?.ui('contentView').blur
      ? opts.topic
      : undefined

  const author = useProfileShadow(opts.author)
  const displayName = author.displayName || author.handle
  const handle = author.handle
  const profileLink = makeProfileLink(author)
  const queryClient = useQueryClient()
  const onOpenAuthor = opts.onOpenAuthor
  const onBeforePressAuthor = useCallback(() => {
    unstableCacheProfileView(queryClient, author)
    onOpenAuthor?.()
  }, [queryClient, author, onOpenAuthor])
  const onBeforePressPost = useCallback(() => {
    unstableCacheProfileView(queryClient, author)
  }, [queryClient, author])

  const timestampLabel = niceDate(i18n, opts.timestamp)
  const {isActive: live} = useActorStatus(author)

  const MaybeLinkText = opts.linkDisabled ? Text : WebOnlyInlineLinkText

  const byline = (
    <View style={[a.flex_row, a.align_end, a.flex_shrink]}>
      <ProfileHoverCard did={author.did}>
        <View style={[a.flex_row, a.align_end, a.flex_shrink]}>
          <MaybeLinkText
            numberOfLines={1}
            to={profileLink}
            label={l`View profile`}
            disableMismatchWarning
            onPress={opts.linkDisabled ? undefined : onBeforePressAuthor}
            style={[
              a.text_md,
              a.font_semi_bold,
              t.atoms.text,
              a.leading_tight,
              a.flex_shrink_0,
              {maxWidth: '70%'},
              web({direction: 'ltr', unicodeBidi: 'isolate'}),
            ]}>
            {forceLTR(
              sanitizeDisplayName(
                displayName,
                opts.moderation?.ui('displayName'),
              ),
            )}
          </MaybeLinkText>
          <ProfileBadges
            profile={author}
            size="sm"
            style={[a.pl_2xs, a.self_center]}
          />
          <MaybeLinkText
            numberOfLines={1}
            to={profileLink}
            label={l`View profile`}
            disableMismatchWarning
            disableUnderline
            onPress={opts.linkDisabled ? undefined : onBeforePressAuthor}
            style={[
              a.text_md,
              t.atoms.text_contrast_medium,
              a.leading_tight,
              {flexShrink: 10},
            ]}>
            {NON_BREAKING_SPACE + sanitizeHandle(handle, '@')}
          </MaybeLinkText>
        </View>
      </ProfileHoverCard>

      <TimeElapsed timestamp={opts.timestamp}>
        {({timeElapsed}) => (
          <MaybeLinkText
            to={opts.postHref}
            label={timestampLabel}
            title={timestampLabel}
            disableMismatchWarning
            disableUnderline
            onPress={opts.linkDisabled ? undefined : onBeforePressPost}
            style={[
              a.pl_xs,
              a.text_md,
              a.leading_tight,
              t.atoms.text_contrast_medium,
              web({
                whiteSpace: 'nowrap',
              }),
            ]}>
            <Text
              style={[a.text_md, a.leading_tight, t.atoms.text_contrast_medium]}
              accessible={false}>
              &middot;{' '}
            </Text>
            {timeElapsed}
          </MaybeLinkText>
        )}
      </TimeElapsed>
      {opts.editedAt && (
        <EditedIcon
          post={{author, uri: opts.postUri}}
          linkDisabled={opts.linkDisabled}
        />
      )}
    </View>
  )

  return (
    <View
      style={[
        a.flex_1,
        a.flex_row,
        a.align_center,
        a.pb_xs,
        a.gap_xs,
        a.z_20,
        opts.style,
      ]}>
      {opts.showAvatar && (
        <View style={[topic ? a.self_start : a.self_center, a.mr_2xs]}>
          <PreviewableUserAvatar
            size={opts.avatarSize || 16}
            profile={author}
            moderation={opts.moderation?.ui('avatar')}
            type={author.associated?.labeler ? 'labeler' : 'user'}
            live={live}
            hideLiveBadge
            disableNavigation={opts.linkDisabled}
          />
        </View>
      )}
      {topic ? (
        <View style={[a.flex_shrink, a.gap_2xs]}>
          {byline}
          <PostTopic value={topic} />
        </View>
      ) : (
        byline
      )}
    </View>
  )
}
PostMeta = memo(PostMeta)
export {PostMeta}
