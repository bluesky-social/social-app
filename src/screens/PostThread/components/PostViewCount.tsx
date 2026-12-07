import {plural} from '@lingui/core/macro'
import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {isNetworkError} from '#/lib/strings/errors'
import {useSetHidePostViewCountsMutation} from '#/state/queries/preferences'
import {useSession} from '#/state/session'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {useFormatPostStatCount} from '#/components/PostControls/util'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {useAgeAssurance} from '#/ageAssurance'
import {useAnalytics} from '#/analytics'
import {type app} from '#/lexicons'

export function PostViewCount({post}: {post: app.bsky.feed.defs.PostView}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const {currentAccount} = useSession()
  const {flags, state} = useAgeAssurance()
  const control = Prompt.usePromptControl()
  const {mutate: setHidePostViewCounts, isPending} =
    useSetHidePostViewCountsMutation()
  const formatCount = useFormatPostStatCount()
  const count = post.viewCount

  function onHideViewCounts() {
    ax.metric('postViewCounts:hide', {context: 'interstitial'})
    setHidePostViewCounts(true, {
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

  if (
    currentAccount?.did !== post.author.did ||
    state.isLoading ||
    !flags.hasDeclaredAge ||
    flags.isDeclaredUnderAdultAge ||
    count === undefined ||
    !Number.isSafeInteger(count) ||
    count < 100
  ) {
    return null
  }

  return (
    <>
      <Button
        testID="postViewCount"
        label={l({
          message: plural(count, {one: '# view', other: '# views'}),
          comment: 'Post view count.',
        })}
        accessibilityHint={l`Shows how view counts work`}
        onPress={() => control.open()}>
        {({hovered}) => {
          const color = hovered ? t.atoms.text : t.atoms.text_contrast_medium
          return (
            <Text style={[a.text_sm, color]}>
              <Trans comment="Post view count. The number is bold and may use compact notation, such as 1.8K.">
                <Text style={[a.text_sm, a.font_semi_bold, color]}>
                  {formatCount(count)}
                </Text>{' '}
                <Plural value={count} one="view" other="views" />
              </Trans>
            </Text>
          )
        }}
      </Button>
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
          </Prompt.DescriptionText>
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
          <Prompt.Action
            testID="hidePostViewCountsButton"
            cta={l`Hide view counts`}
            color="secondary"
            disabled={isPending}
            onPress={onHideViewCounts}
          />
        </Prompt.Actions>
      </Prompt.Outer>
    </>
  )
}
