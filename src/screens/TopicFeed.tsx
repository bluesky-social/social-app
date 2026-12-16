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
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {ArrowShareRight_Stroke2_Corner2_Rounded as ShareArrowIcon} from '#/components/icons/Arrow'
import {Clock_Stroke2_Corner0_Rounded as ClockIcon} from '#/components/icons/Clock'
import {EditBig_Stroke2_Corner2_Rounded as EditIcon} from '#/components/icons/EditBig'
import {Flame_Stroke2_Corner1_Rounded as FlameIcon} from '#/components/icons/Flame'
import * as Layout from '#/components/Layout'
import * as Menu from '#/components/Menu'
import {TopicPostList} from '#/components/Post/TopicPostList'
import {Pressable} from '#/components/Pressable'
import {Text} from '#/components/Typography'
import {Features, useAnalytics} from '#/analytics'
import {app} from '#/lexicons'

export default function TopicFeedScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'TopicFeed'>) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const topic = route.params?.topic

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

function TopicFeed({topic}: {topic: string}) {
  const {t: l, i18n} = useLingui()
  const t = useTheme()
  const {currentAccount} = useSession()
  const {data: profile} = useProfileQuery({did: currentAccount?.did})
  const {openComposer} = useOpenComposer()
  const queryClient = useQueryClient()
  const [sort, setSort] = useState<'top' | 'latest'>('top')
  const results = useSearchPostsV2Query({query: '', topic, sort, enabled: true})
  const topicInfo = useRecentTopic(topic)
  const count = topicInfo?.postCountWindow
  const composeLabel = l`Post about ${topic}`

  const onShare = () => {
    void shareUrl(new URL(makeTopicLink(topic), 'https://bsky.app').toString())
  }

  const onCompose = () => {
    openComposer({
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
            <Layout.Header.TitleText>{topic}</Layout.Header.TitleText>
            {count !== undefined && (
              <Layout.Header.SubtitleText>
                {plural(count, {
                  one: '# recent post',
                  other: `${formatCount(i18n, count)} recent posts`,
                })}
              </Layout.Header.SubtitleText>
            )}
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
          <Layout.Header.Slot>
            <Menu.Root>
              <Menu.Trigger label={l`Sort topic posts`}>
                {({props}) => (
                  <Button
                    label={l`Sort topic posts`}
                    size="small"
                    color="secondary"
                    shape="round"
                    {...props}>
                    <ButtonIcon
                      icon={sort === 'top' ? FlameIcon : ClockIcon}
                      size="md"
                    />
                  </Button>
                )}
              </Menu.Trigger>
              <Menu.Outer>
                <Menu.Group>
                  <Menu.Item label={l`Popular`} onPress={() => setSort('top')}>
                    <Menu.ItemIcon icon={FlameIcon} />
                    <Menu.ItemText>{l`Popular`}</Menu.ItemText>
                    <Menu.ItemRadio selected={sort === 'top'} />
                  </Menu.Item>
                  <Menu.Item
                    label={l`Recent`}
                    onPress={() => setSort('latest')}>
                    <Menu.ItemIcon icon={ClockIcon} />
                    <Menu.ItemText>{l`Recent`}</Menu.ItemText>
                    <Menu.ItemRadio selected={sort === 'latest'} />
                  </Menu.Item>
                </Menu.Group>
              </Menu.Outer>
            </Menu.Root>
          </Layout.Header.Slot>
        </Layout.Header.Outer>
        {currentAccount && (
          <Pressable
            testID="topicComposePrompt"
            accessibilityRole="button"
            accessibilityLabel={composeLabel}
            accessibilityHint={undefined}
            style={({pressed, hovered}) => [
              a.flex_row,
              a.align_center,
              a.w_full,
              a.pr_md,
              a.py_sm,
              a.border_b,
              t.atoms.border_contrast_low,
              pressed || hovered ? t.atoms.bg_contrast_50 : t.atoms.bg,
              {columnGap: 10, paddingLeft: POST_AVATAR_INSET},
            ]}
            onPress={onCompose}>
            <UserAvatar
              size={42}
              avatar={profile?.avatar}
              type={profile?.associated?.labeler ? 'labeler' : 'user'}
            />
            <Text
              numberOfLines={1}
              style={[a.flex_shrink, a.text_md, t.atoms.text_contrast_low]}>
              {composeLabel}
            </Text>
          </Pressable>
        )}
      </Layout.Center>
      <View style={a.flex_1}>
        <TopicPostList key={sort} results={results} />
      </View>
      {currentAccount && (
        <FAB
          testID="topicComposeFAB"
          onPress={onCompose}
          icon={<EditIcon size="lg" fill={t.palette.white} />}
          accessibilityRole="button"
          accessibilityLabel={composeLabel}
          accessibilityHint=""
        />
      )}
    </Layout.Screen>
  )
}
