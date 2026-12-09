import {useEffect, useRef} from 'react'
import {View} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {moderatePost} from '@bsky/sdk/moderation'
import {RichText as RichTextAPI} from '@bsky/sdk/richtext'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {useSetPostTitle} from '#/lib/hooks/useSetPostTitle'
import {makeProfileLink} from '#/lib/routes/links'
import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import {makeRecordUri} from '#/lib/strings/url-helpers'
import {matchXrpcError} from '#/lib/xrpc-error'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {usePostVersionsQuery} from '#/state/queries/post-versions'
import {useSession} from '#/state/session'
import {PostMeta} from '#/view/com/util/PostMeta'
import {PreviewableUserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, useTheme} from '#/alf'
import {BetaTag} from '#/components/BetaTag'
import {Heart2_Stroke2_Corner0_Rounded as HeartIcon} from '#/components/icons/Heart2'
import {Reply_Stroke2_Corner0_Rounded as ReplyIcon} from '#/components/icons/Reply'
import {Repost_Stroke2_Corner3_Rounded as RepostIcon} from '#/components/icons/Repost'
import * as Layout from '#/components/Layout'
import {Link} from '#/components/Link'
import {ListMaybePlaceholder} from '#/components/Lists'
import {ContentHider} from '#/components/moderation/ContentHider'
import {PostAlerts} from '#/components/moderation/PostAlerts'
import {Embed, PostEmbedViewContext} from '#/components/Post/Embed'
import {useFormatPostStatCount} from '#/components/PostControls/util'
import {RichText} from '#/components/RichText'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {Features, isOnForBetaUser} from '#/analytics/features'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {type Embed as TEmbed, parseEmbed} from '#/types/bsky/post'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'PostEditHistory'>

export function PostEditHistoryScreen({route}: Props) {
  const {t: l} = useLingui()
  const {name, rkey} = route.params
  const uri = makeRecordUri(name, 'app.bsky.feed.post', rkey)
  const {data, error, isLoading, refetch} = usePostVersionsQuery({uri})
  const versions = data?.versions ?? []
  useSetPostTitle(versions[0]?.author)
  useViewMetric(versions)

  const notFound =
    matchXrpcError(error, app.bsky.feed.getPostVersions) === 'NotFound'

  return (
    <Layout.Screen testID="postEditHistoryScreen">
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            <Layout.Header.TitleText>
              <Trans>Edit history</Trans>
            </Layout.Header.TitleText>
            {isOnForBetaUser(Features.PostEditingEnable) && (
              <Link
                to={{screen: 'BetaFeaturesSettings'}}
                label={l`Beta features`}
                accessibilityHint={l`Opens your beta features settings`}
                hitSlop={HITSLOP_10}>
                <BetaTag />
              </Link>
            )}
          </View>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      {versions.length === 0 ? (
        <ListMaybePlaceholder
          isLoading={isLoading}
          isError={!!error && !notFound}
          onRetry={refetch}
          emptyTitle={l`Post not found`}
          emptyMessage={l`The post may have been deleted.`}
        />
      ) : (
        <Layout.Content>
          {versions.map((version, index) => (
            <PostVersion
              key={version.cid}
              post={version}
              previous={versions[index + 1]}
              labelText={
                index === versions.length - 1 ? (
                  <Trans>Original</Trans>
                ) : index === 0 ? (
                  <Trans>Edited</Trans>
                ) : (
                  <Trans>Previous edit</Trans>
                )
              }
            />
          ))}
        </Layout.Content>
      )}
    </Layout.Screen>
  )
}

function useViewMetric(versions: app.bsky.feed.defs.PostView[]) {
  const ax = useAnalytics()
  const {currentAccount} = useSession()
  const hasLogged = useRef(false)
  // The route's URI usually has a handle, so use the DID-based one that the
  // other edit events log
  const uri = versions[0]?.uri
  const author = versions[0]?.author.did
  useEffect(() => {
    if (hasLogged.current || !uri || !author) return
    hasLogged.current = true
    ax.metric('post:editHistory:view', {
      uri,
      authorDid: author,
      versionCount: versions.length,
      isAuthor: author === currentAccount?.did,
    })
  }, [ax, uri, author, versions.length, currentAccount?.did])
}

/**
 * One version of the post. Counts and viewer state in `post` cover only this
 * version, so there are no controls to act on it.
 */
function PostVersion({
  post,
  previous,
  labelText,
}: {
  post: app.bsky.feed.defs.PostView
  previous?: app.bsky.feed.defs.PostView
  labelText: React.ReactNode
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderatePost(post, moderationOpts)
    : undefined
  const record = bsky.matches(app.bsky.feed.post, post.record)
    ? post.record
    : undefined
  const richText = record
    ? new RichTextAPI({text: record.text, facets: record.facets})
    : undefined
  const postHref = makeProfileLink(
    post.author,
    'post',
    new AtUri(post.uri).rkey,
  )
  const altTextEdited = !!previous && !altTextsEqual(previous.embed, post.embed)
  const languageChanged = !!previous && !langsEqual(previous.record, record)

  return (
    <View
      style={[
        a.gap_md,
        a.py_md,
        a.pl_md,
        a.pr_lg,
        a.border_b,
        t.atoms.border_contrast_low,
      ]}>
      <Text style={[a.text_md, a.font_bold]}>{labelText}</Text>
      <View style={[a.flex_row, a.align_start, a.gap_sm]}>
        <PreviewableUserAvatar
          size={42}
          profile={post.author}
          moderation={moderation?.ui('avatar')}
          type={post.author.associated?.labeler ? 'labeler' : 'user'}
        />
        <View style={[a.flex_1]}>
          <PostMeta
            author={post.author}
            moderation={moderation}
            timestamp={post.editedAt ?? post.indexedAt}
            postHref={postHref}
            postUri={post.uri}
          />
          <ContentHider modui={moderation?.ui('contentView')}>
            {moderation && (
              <PostAlerts
                post={post}
                modui={moderation.ui('contentView')}
                style={[a.pb_xs]}
              />
            )}
            {richText?.text ? (
              <RichText
                enableTags
                value={richText}
                style={[a.flex_1, a.text_md]}
                authorHandle={post.author.handle}
                shouldProxyLinks
              />
            ) : null}
            {post.embed ? (
              <View>
                <Embed
                  embed={post.embed}
                  moderation={moderation}
                  viewContext={PostEmbedViewContext.Feed}
                  post={post}
                />
                {altTextEdited && (
                  <View
                    pointerEvents="none"
                    style={[
                      a.absolute,
                      // Media embeds start a.mt_sm below the text
                      {top: a.mt_sm.marginTop + 8, left: 8},
                    ]}>
                    <ChangeBadge text={l`ALT text edited`} overlay />
                  </View>
                )}
              </View>
            ) : null}
            {languageChanged && (
              <View style={[a.flex_row, a.mt_sm]}>
                <ChangeBadge text={l`Language changed`} />
              </View>
            )}
          </ContentHider>
          <VersionCounts post={post} />
        </View>
      </View>
    </View>
  )
}

function ChangeBadge({text, overlay}: {text: string; overlay?: boolean}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.px_sm,
        overlay
          ? [t.atoms.bg_contrast_25, {opacity: 0.9}]
          : t.atoms.bg_contrast_50,
        {paddingVertical: 6, borderRadius: 6},
      ]}>
      <Text style={[a.text_xs, a.font_medium, t.atoms.text]}>{text}</Text>
    </View>
  )
}

function langsEqual(before: unknown, after: unknown) {
  const langsBefore = getLangs(before)
  const langsAfter = getLangs(after)
  return langsBefore.join(',') === langsAfter.join(',')
}

function getLangs(record: unknown): string[] {
  return bsky.matches(app.bsky.feed.post, record) ? (record.langs ?? []) : []
}

function VersionCounts({post}: {post: app.bsky.feed.defs.PostView}) {
  const t = useTheme()
  const formatCount = useFormatPostStatCount()

  const replyCount = post.replyCount ?? 0
  const repostCount = post.repostCount ?? 0
  const likeCount = post.likeCount ?? 0
  // Empty counts look like tappable post controls, so leave them out
  const counts = [
    {
      key: 'reply',
      icon: ReplyIcon,
      count: replyCount,
      label: plural(replyCount, {one: '# reply', other: '# replies'}),
    },
    {
      key: 'repost',
      icon: RepostIcon,
      count: repostCount,
      label: plural(repostCount, {one: '# repost', other: '# reposts'}),
    },
    {
      key: 'like',
      icon: HeartIcon,
      count: likeCount,
      label: plural(likeCount, {one: '# like', other: '# likes'}),
    },
  ].filter(({count}) => count > 0)

  if (counts.length === 0) return null

  return (
    <View style={[a.flex_row, a.align_center, a.gap_xl, a.pt_sm]}>
      {counts.map(({key, icon: Icon, count, label}) => (
        <View
          key={key}
          accessible
          accessibilityLabel={label}
          accessibilityHint=""
          style={[a.flex_row, a.align_center, a.gap_xs, {minWidth: 43}]}>
          <Icon width={18} fill={t.palette.contrast_500} />
          <Text
            style={[a.text_xs, a.font_medium, {color: t.palette.contrast_500}]}>
            {formatCount(count)}
          </Text>
        </View>
      ))}
    </View>
  )
}

/**
 * Whether two versions' media carry the same alt text. Only alt text can
 * change in an edit, so the media itself is assumed to match.
 */
function altTextsEqual(
  before: app.bsky.feed.defs.PostView['embed'],
  after: app.bsky.feed.defs.PostView['embed'],
) {
  const altsBefore = getAltTexts(parseEmbed(before))
  const altsAfter = getAltTexts(parseEmbed(after))
  return (
    altsBefore.length === altsAfter.length &&
    altsBefore.every((alt, index) => alt === altsAfter[index])
  )
}

function getAltTexts(embed: TEmbed): string[] {
  switch (embed.type) {
    case 'images':
      return embed.view.images.map(image => image.alt)
    case 'gallery':
      return embed.view.items.map(item =>
        bsky.isType(app.bsky.embed.gallery.viewImage, item) ? item.alt : '',
      )
    case 'video':
      return [embed.view.alt ?? '']
    case 'post_with_media':
      return getAltTexts(embed.media)
    default:
      return []
  }
}
