import {plural} from '@lingui/core/macro'
import {Plural, Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useIsMutating} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {isNetworkError} from '#/lib/strings/errors'
import {Nux, saveNuxMutationKey, useNux, useSaveNux} from '#/state/queries/nuxs'
import {
  usePreferencesQuery,
  useSetHidePostViewCountsMutation,
} from '#/state/queries/preferences'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Divider} from '#/components/Divider'
import * as Toggle from '#/components/forms/Toggle'
import {createStaticClickIfUnmodified, InlineLinkText} from '#/components/Link'
import {useFormatPostStatCount} from '#/components/PostControls/util'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {useAgeAssurance} from '#/ageAssurance'
import {useAnalytics} from '#/analytics'
import {Dot} from '#/features/nuxs/components/Dot'
import {type app} from '#/lexicons'

const completeViewCountHint = {
  id: Nux.PostViewCountHint,
  completed: true,
  data: undefined,
} as const

export function PostViewCount({post}: {post: app.bsky.feed.defs.PostView}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const navigation = useNavigation<NavigationProp>()
  const {currentAccount} = useSession()
  const {flags, state} = useAgeAssurance()
  const control = Prompt.usePromptControl()
  const {data: preferences} = usePreferencesQuery()
  const {mutate: setHidePostViewCounts, isPending} =
    useSetHidePostViewCountsMutation()
  const {nux, status: nuxStatus} = useNux(Nux.PostViewCountHint)
  const {mutate: saveNux} = useSaveNux()
  // Keep the hint hidden when another post mounts before preferences refetch.
  const savingHint = useIsMutating({
    mutationKey: saveNuxMutationKey,
    predicate: mutation => mutation.state.variables === completeViewCountHint,
  })
  const showHint = nuxStatus === 'ready' && !nux?.completed && savingHint === 0
  const formatCount = useFormatPostStatCount()
  const count = post.viewCount
  const showViewCounts = preferences?.bskyAppState.hidePostViewCounts !== true

  function onPressViewCount() {
    if (showHint) {
      saveNux(completeViewCountHint)
    }
    control.open()
  }

  function onShowViewCountsChange(show: boolean) {
    ax.metric(show ? 'postViewCounts:show' : 'postViewCounts:hide', {
      context: 'interstitial',
    })
    setHidePostViewCounts(!show, {
      onError: error => {
        Toast.show(
          l`There was an issue saving your preference. Please try again.`,
        )
        if (!isNetworkError(error)) {
          ax.logger.error('Failed to save post view count preference', {
            safeMessage: error,
          })
        }
      },
    })
  }

  function onOpenSettings() {
    control.close(() => {
      navigation.navigate('ContentAndMediaSettings')
    })
  }

  if (
    currentAccount?.did !== post.author.did ||
    state.isLoading ||
    !flags.hasDeclaredAge ||
    flags.isDeclaredUnderAdultAge ||
    count === undefined ||
    !Number.isSafeInteger(count) ||
    count < 1
  ) {
    return null
  }

  return (
    <>
      {preferences && showViewCounts && (
        <Button
          testID="postViewCount"
          label={l({
            message: plural(count, {one: '# view', other: '# views'}),
            comment: 'Post view count.',
          })}
          accessibilityHint={l`Opens view count information and settings`}
          onPress={onPressViewCount}
          style={a.gap_xs}>
          {({hovered}) => {
            const color = hovered ? t.atoms.text : t.atoms.text_contrast_medium
            return (
              <>
                <Text style={[a.text_sm, color]}>
                  <Trans comment="Post view count. The number is bold and may use compact notation, such as 1.8K.">
                    <Text style={[a.text_sm, a.font_semi_bold, color]}>
                      {formatCount(count)}
                    </Text>{' '}
                    <Plural value={count} one="view" other="views" />
                  </Trans>
                </Text>
                {showHint && <Dot inline />}
              </>
            )
          }}
        </Button>
      )}
      <Prompt.Outer control={control} testID="postViewCountDialog">
        <Prompt.Content>
          <Prompt.TitleText>
            <Trans>Post view count</Trans>
          </Prompt.TitleText>
          <Prompt.DescriptionText>
            <Trans>
              An estimate of how many times people saw your post on Bluesky. No
              one else can see this number.
            </Trans>
            {'\n\n'}
            <Trans>
              If you like, you can disable view counts below. You can re-enable
              them at any time from your{' '}
              <InlineLinkText
                to={{screen: 'ContentAndMediaSettings'}}
                label={l`Content and media`}
                style={[a.text_md, a.leading_snug]}
                {...createStaticClickIfUnmodified(onOpenSettings)}>
                Content and media
              </InlineLinkText>{' '}
              settings.
            </Trans>
          </Prompt.DescriptionText>
          <Divider />
          <Toggle.Item
            name="show_post_view_counts"
            testID="postViewCountDialogToggle"
            label={l`See view counts on your posts`}
            value={showViewCounts}
            disabled={!preferences || isPending}
            onChange={onShowViewCountsChange}
            style={[a.w_full, a.py_lg]}>
            <Toggle.LabelText style={[a.flex_1, a.text_md, a.font_normal]}>
              <Trans>See view counts on your posts</Trans>
            </Toggle.LabelText>
            <Toggle.Platform />
          </Toggle.Item>
          <Divider style={[a.mb_lg]} />
        </Prompt.Content>
        <Prompt.Actions>
          <Button
            label={l`Got it`}
            size="large"
            color="primary"
            onPress={() => control.close()}>
            <ButtonText>
              <Trans>Got it</Trans>
            </ButtonText>
          </Button>
        </Prompt.Actions>
      </Prompt.Outer>
    </>
  )
}
