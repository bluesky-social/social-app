import {useState} from 'react'
import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'
import {useQueryClient} from '@tanstack/react-query'

import {HITSLOP_10} from '#/lib/constants'
import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {makeTopicLink} from '#/lib/routes/links'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import {shareUrl} from '#/lib/sharing'
import {useProfileQuery} from '#/state/queries/profile'
import {
  searchPostsV2QueryKey,
  useSearchPostsV2Query,
} from '#/state/queries/search-posts-v2'
import {useSession} from '#/state/session'
import {useRecentTopic} from '#/view/com/composer/topics/recentTopics'
import {POST_AVATAR_INSET} from '#/view/com/post/Post'
import {FAB} from '#/view/com/util/fab/FAB'
import {formatCount} from '#/view/com/util/numeric/format'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {NotFoundScreen} from '#/view/screens/NotFound'
import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ComposerPromptMediaActions,
  type ComposerPromptMediaOptions,
} from '#/components/ComposerPromptMediaActions'
import * as Dialog from '#/components/Dialog'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareArrowIcon} from '#/components/icons/Arrow'
import {EditBig_Stroke2_Corner2_Rounded as EditIcon} from '#/components/icons/EditBig'
import {TinyChevronBottom_Stroke2_Corner0_Rounded as SortChevronIcon} from '#/components/icons/TinyChevronBottom'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import * as InlineMenu from '#/components/InlineMenu'
import * as Layout from '#/components/Layout'
import {TopicPostList} from '#/components/Post/TopicPostList'
import {Pressable} from '#/components/Pressable'
import {H2, Text} from '#/components/Typography'
import {Features, useAnalytics} from '#/analytics'
import {app} from '#/lexicons'

export default function TopicFeedScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'TopicFeed'>) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const topic = route.params?.value

  if (!ax.features.enabled(Features.TopicsEnable)) {
    return <NotFoundScreen />
  }

  if (topic && app.bsky.feed.post.topic.matches({value: topic})) {
    return <TopicFeed key={topic} topic={topic} />
  }

  return (
    <Layout.Screen>
      <Layout.Center>
        <Layout.Header.Outer>
          <Layout.Header.BackButton />
          <Layout.Header.Content>
            <Layout.Header.TitleText>{l`Topic`}</Layout.Header.TitleText>
          </Layout.Header.Content>
        </Layout.Header.Outer>
        <Text style={a.p_lg}>{l`This topic is unavailable.`}</Text>
      </Layout.Center>
    </Layout.Screen>
  )
}

function TopicFeed({
  topic,
  trending = false,
}: {
  topic: string
  trending?: boolean
}) {
  const {t: l, i18n} = useLingui()
  const t = useTheme()
  const {currentAccount} = useSession()
  const {data: profile} = useProfileQuery({did: currentAccount?.did})
  const {openComposer} = useOpenComposer()
  const queryClient = useQueryClient()
  const [sort, setSort] = useState<'top' | 'latest'>('top')
  const aboutControl = Dialog.useDialogControl()
  const results = useSearchPostsV2Query({query: '', topic, sort, enabled: true})
  const topicInfo = useRecentTopic(topic)
  const totalCount = topicInfo?.postCount
  const recentCount = topicInfo?.postCountWindow
  const composeLabel = l`Post about ${topic}`
  const aboutTitle = trending ? l`Trending topic feed` : l`Topic feed`
  const aboutDescription = trending
    ? l`${topic} is trending, which means lots of people are posting about it right now. This feed brings those posts together, and anything you post here is added to the topic. Trending topics change throughout the day.`
    : l`This feed brings together posts about ${topic}, so you can keep up without following everyone in the conversation. Anything you post here is added to the topic and shows its name.`
  const topLabel = l`Top`
  const latestLabel = l`Latest`
  const sortLabel = sort === 'top' ? topLabel : latestLabel
  const sortButtonLabel = l`Sort topic posts: ${sortLabel}`

  const onShare = () => {
    void shareUrl(new URL(makeTopicLink(topic), 'https://bsky.app').toString())
  }

  const onCompose = (media?: ComposerPromptMediaOptions) => {
    openComposer({
      ...media,
      topic: {value: topic},
      onPostSuccess: () => {
        void queryClient.invalidateQueries({
          queryKey: searchPostsV2QueryKey({query: '', sort, topic}),
        })
      },
    })
  }

  return (
    <Layout.Screen>
      <Layout.Center style={a.z_10}>
        <Layout.Header.Outer>
          <Layout.Header.BackButton />
          <Layout.Header.Content align="left">
            <Pressable
              testID="topicAboutButton"
              accessibilityRole="button"
              accessibilityLabel={
                trending ? l`About trending topic ${topic}` : l`About ${topic}`
              }
              accessibilityHint={l`Explains what topic feeds are`}
              style={[
                a.self_start,
                a.max_w_full,
                a.flex_row,
                a.align_center,
                a.gap_2xs,
              ]}
              onPress={() => aboutControl.open()}>
              {trending && (
                <TrendingIcon
                  aria-hidden
                  size="sm"
                  fill={t.palette.primary_500}
                  style={a.flex_shrink_0}
                />
              )}
              <Layout.Header.TitleText style={a.flex_shrink}>
                {topic}
              </Layout.Header.TitleText>
            </Pressable>
            {recentCount !== undefined && recentCount > 0 ? (
              <Layout.Header.SubtitleText>
                {plural(recentCount, {
                  one: '# recent post',
                  other: `${formatCount(i18n, recentCount)} recent posts`,
                })}
              </Layout.Header.SubtitleText>
            ) : totalCount !== undefined ? (
              <Layout.Header.SubtitleText>
                {plural(totalCount, {
                  one: '# post',
                  other: `${formatCount(i18n, totalCount)} posts`,
                })}
              </Layout.Header.SubtitleText>
            ) : null}
          </Layout.Header.Content>
          <Layout.Header.Slot>
            <Button
              label={l`Share topic`}
              size="small"
              variant="ghost"
              color="secondary"
              shape="round"
              hitSlop={HITSLOP_10}
              onPress={onShare}>
              <ButtonIcon icon={ShareArrowIcon} size="md" />
            </Button>
          </Layout.Header.Slot>
          <View style={a.z_50}>
            <InlineMenu.Root>
              <InlineMenu.Trigger label={sortButtonLabel}>
                {({props, control}) => (
                  <Button
                    testID="topicSortButton"
                    label={sortButtonLabel}
                    size="small"
                    variant="ghost"
                    color="secondary"
                    style={[a.px_sm, control.isOpen && t.atoms.bg_contrast_50]}
                    {...props}>
                    <ButtonText>{sortLabel}</ButtonText>
                    <SortChevronIcon
                      aria-hidden
                      size="2xs"
                      fill={t.atoms.text_contrast_high.color}
                    />
                  </Button>
                )}
              </InlineMenu.Trigger>
              <InlineMenu.Outer>
                <InlineMenu.Item
                  label={topLabel}
                  accessibilityState={{selected: sort === 'top'}}
                  onPress={() => setSort('top')}>
                  <InlineMenu.ItemText>{topLabel}</InlineMenu.ItemText>
                  <InlineMenu.ItemRadio selected={sort === 'top'} />
                </InlineMenu.Item>
                <InlineMenu.Item
                  label={latestLabel}
                  accessibilityState={{selected: sort === 'latest'}}
                  onPress={() => setSort('latest')}>
                  <InlineMenu.ItemText>{latestLabel}</InlineMenu.ItemText>
                  <InlineMenu.ItemRadio selected={sort === 'latest'} />
                </InlineMenu.Item>
              </InlineMenu.Outer>
            </InlineMenu.Root>
          </View>
        </Layout.Header.Outer>
        {currentAccount && (
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.w_full,
              a.pr_md,
              a.border_b,
              t.atoms.border_contrast_low,
              t.atoms.bg,
            ]}>
            <Pressable
              testID="topicComposePrompt"
              accessibilityRole="button"
              accessibilityLabel={composeLabel}
              accessibilityHint={undefined}
              style={({pressed, hovered}) => [
                a.flex_1,
                a.flex_row,
                a.align_center,
                a.pr_md,
                a.py_sm,
                (pressed || hovered) && t.atoms.bg_contrast_50,
                {columnGap: 10, paddingLeft: POST_AVATAR_INSET},
              ]}
              onPress={() => onCompose()}>
              <UserAvatar
                size={42}
                avatar={profile?.avatar}
                type={profile?.associated?.labeler ? 'labeler' : 'user'}
              />
              <Text
                numberOfLines={1}
                style={[a.flex_shrink, a.text_md, t.atoms.text_contrast_low]}>
                {l`Post to this topic`}
              </Text>
            </Pressable>
            <ComposerPromptMediaActions onOpenComposer={onCompose} />
          </View>
        )}
      </Layout.Center>
      <View style={a.flex_1}>
        <TopicPostList key={sort} results={results} hideTopic />
      </View>
      {currentAccount && (
        <FAB
          testID="topicComposeFAB"
          onPress={() => onCompose()}
          icon={<EditIcon size="lg" fill={t.palette.white} />}
          accessibilityRole="button"
          accessibilityLabel={composeLabel}
          accessibilityHint=""
        />
      )}
      <Dialog.Outer
        control={aboutControl}
        nativeOptions={{preventExpansion: true}}>
        <Dialog.Handle />
        <Dialog.ScrollableInner label={aboutTitle} style={web({maxWidth: 400})}>
          <View style={a.gap_xl}>
            <View style={a.gap_sm}>
              <H2
                accessibilityRole="header"
                style={[
                  a.text_2xl,
                  a.font_semi_bold,
                  a.leading_tight,
                  web(a.pr_4xl),
                ]}>
                {aboutTitle}
              </H2>
              <Text
                style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
                {aboutDescription}
              </Text>
            </View>
            <Button
              label={l`Got it`}
              size="large"
              color="primary"
              onPress={() => aboutControl.close()}>
              <ButtonText>{l`Got it`}</ButtonText>
            </Button>
          </View>
          <Dialog.Close />
        </Dialog.ScrollableInner>
      </Dialog.Outer>
    </Layout.Screen>
  )
}
