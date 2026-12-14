import {View} from 'react-native'
import {AtUri, isAtUriString} from '@atproto/syntax'
import {
  matchMuteWords,
  moderatePost,
  moderateProfile,
} from '@bsky/sdk/moderation'
import {Trans, useLingui} from '@lingui/react/macro'

import {createSanitizedDisplayName} from '#/lib/moderation/create-sanitized-display-name'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePostQuery} from '#/state/queries/post'
import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {ButtonText} from '#/components/Button'
import {Link} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {ContentHider} from '#/components/moderation/ContentHider'
import {PostAlerts} from '#/components/moderation/PostAlerts'
import {Text} from '#/components/Typography'
import {app, type tools} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {canShowBskyRecordSnapshot} from './bskyRecordSnapshot'
import {BskyRecordSnapshotPreview} from './BskyRecordSnapshotPreview'
import {isEditedSinceReport, postCidMatch} from './postCidMatch'

type Report = Pick<
  tools.ozone.inbox.getReport.$OutputBody['report'],
  'subject' | 'record'
>

export function PostSubjectPreview({
  report,
  enforcement,
  uri,
  subjectLabel,
  allowOwnRecordSnapshot = false,
  allowReportRecordSnapshot = false,
}: {
  report: Report
  enforcement?: tools.ozone.inbox.defs.EnforcementView
  uri: AtUri
  subjectLabel: string
  allowOwnRecordSnapshot?: boolean
  allowReportRecordSnapshot?: boolean
}) {
  const t = useTheme()
  const {i18n, t: l} = useLingui()
  const moderationOpts = useModerationOpts()
  const {currentAccount, hasSession} = useSession()
  const postQuery = usePostQuery(uri.toString())
  const cidMatch =
    postQuery.data &&
    'cid' in report.subject &&
    postCidMatch(postQuery.data, report.subject.cid)
  const isEdited =
    !cidMatch &&
    !!postQuery.data &&
    'cid' in report.subject &&
    isEditedSinceReport(postQuery.data, report.subject.cid, report.record)
  const post = cidMatch || isEdited ? postQuery.data : undefined
  const isOwnPost = hasSession && uri.host === currentAccount?.did
  // A blob match identifies the current media, not the original post text.
  const record =
    cidMatch === 'embed' &&
    post &&
    bsky.matches(app.bsky.feed.post, post.record, {strict: false})
      ? post.record
      : bsky.matches(app.bsky.feed.post, report.record)
        ? report.record
        : post && bsky.matches(app.bsky.feed.post, post.record, {strict: false})
          ? post.record
          : undefined
  /*
   * Ozone can return the owner's removed record even when AppView cannot.
   * Reported records use the separate text-only fallback below.
   */
  const canUseSnapshot =
    allowOwnRecordSnapshot &&
    isOwnPost &&
    bsky.matches(app.bsky.feed.post, report.record)
  const parentUri =
    record?.reply && isAtUriString(record.reply.parent.uri, {strict: false})
      ? new AtUri(record.reply.parent.uri)
      : undefined
  const {data: parentProfile} = useProfileQuery({did: parentUri?.host})
  const parentName =
    parentProfile && moderationOpts
      ? createSanitizedDisplayName(
          parentProfile,
          false,
          moderateProfile(parentProfile, moderationOpts).ui('displayName'),
        )
      : undefined
  const moderation =
    post && moderationOpts ? moderatePost(post, moderationOpts) : undefined
  // Edits can only change text and langs, so check the reported version's too.
  if (isEdited && moderation && moderationOpts && record && !isOwnPost) {
    moderation.addMutedWord(
      matchMuteWords({
        mutedWords: moderationOpts.prefs.mutedWords,
        text: record.text,
        facets: record.facets,
        outlineTags: record.tags,
        languages: record.langs,
        actor: post?.author,
      }),
    )
  }
  const canOpenPost =
    currentAccount?.status !== 'takendown' &&
    post &&
    moderation &&
    postQuery.isSuccess &&
    enforcement?.state !== 'removed' &&
    enforcement?.state !== 'takendown'
  const title =
    post && moderation && record?.reply
      ? parentName
        ? l`Reply to ${parentName}`
        : l`Reply`
      : subjectLabel
  const isLoading = postQuery.isPending || (!!post && !moderationOpts)
  const text = record?.text ? (
    <Text emoji numberOfLines={2} style={[a.text_md]}>
      <Trans>“{record.text}”</Trans>
    </Text>
  ) : null

  if (
    allowReportRecordSnapshot &&
    !isLoading &&
    !post &&
    canShowBskyRecordSnapshot(uri, report)
  ) {
    return (
      <BskyRecordSnapshotPreview
        report={report}
        uri={uri}
        subjectLabel={subjectLabel}
        liveLabels={postQuery.data?.labels}
        liveCid={
          postQuery.data?.uri === uri.toString()
            ? postQuery.data.cid
            : undefined
        }
      />
    )
  }

  return (
    <View testID="moderationInboxPostPreview" style={[a.gap_sm]}>
      <Text emoji style={[a.text_md, a.font_semi_bold]}>
        {title}
      </Text>
      {isLoading ? (
        <Loader size="md" />
      ) : record && ((post && moderation) || canUseSnapshot) ? (
        <>
          {post && moderation ? (
            <ContentHider modui={moderation.ui('contentView')}>
              <PostAlerts
                post={post}
                modui={moderation.ui('contentView')}
                style={[a.pb_xs]}
              />
              {text}
            </ContentHider>
          ) : (
            text
          )}
          {cidMatch === 'embed' ? (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              <Trans>Current version of post</Trans>
            </Text>
          ) : isEdited ? (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              {isOwnPost ? (
                <Trans>You edited this post after it was reported</Trans>
              ) : (
                <Trans>Post was edited after you reported it</Trans>
              )}
            </Text>
          ) : null}
          <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
            <Trans>
              Posted{' '}
              {i18n.date(new Date(record.createdAt), {dateStyle: 'medium'})}
            </Trans>
          </Text>
          {canOpenPost ? (
            <View style={[a.align_start]}>
              <Link
                testID="moderationInboxOpenPost"
                to={{
                  screen: 'PostThread',
                  params: {name: uri.host, rkey: uri.rkey},
                }}
                label={l`Open post`}
                size="tiny"
                color="secondary">
                <ButtonText>
                  <Trans>Open post</Trans>
                </ButtonText>
              </Link>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <Text style={[a.text_md]}>
            <Trans>Post unavailable</Trans>
          </Text>
          {record ? (
            <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
              <Trans>
                Posted{' '}
                {i18n.date(new Date(record.createdAt), {dateStyle: 'medium'})}
              </Trans>
            </Text>
          ) : null}
        </>
      )}
    </View>
  )
}
