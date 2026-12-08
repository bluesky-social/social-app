import {View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {createHitslop} from '#/lib/constants'
import {useTickEveryMinute} from '#/state/shell'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Toggle from '#/components/forms/Toggle'
import {Check_Stroke2_Corner0_Rounded as CheckIcon} from '#/components/icons/Check'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {type PollView} from '#/features/polls/types'

/**
 * 48pt of content plus the 1pt border on each side, as in the design. The same
 * in every state, so rows don't jump.
 */
const ROW_HEIGHT = 50
/**
 * Half the gap between rows, so taps in the gap go to the nearer row. Toggle's
 * default is wider than the gap, so neighboring rows' targets would overlap.
 */
const ROW_HITSLOP = createHitslop(a.gap_sm.gap / 2)

/**
 * Text-only poll shown under a post. Tapping an option votes at once, and
 * votes are final. Creators can't vote in their own polls.
 */
export function PollCard({
  poll,
  isVotePending = false,
  onVote,
  onClosePoll,
}: {
  poll: PollView
  /** Blocks further votes, e.g. a quick second tap, while one is saving. */
  isVotePending?: boolean
  onVote?: (option: number) => void
  /** Called after the creator confirms closing the poll early. */
  onClosePoll?: () => void
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const closePromptControl = Prompt.usePromptControl()

  const msLeft = Date.parse(poll.endsAt) - Date.now()
  const isEnded = !!poll.closedAt || msLeft <= 0
  // Re-renders each minute so the footer counts down and flips to ended live
  useTickEveryMinute(!isEnded)

  const votedOption = poll.viewer.votedOption
  const canVote =
    votedOption === undefined && !isEnded && !poll.viewer.isCreator
  const formattedVotes = formatCount(i18n, poll.totalVotes)

  return (
    <View testID="pollCard" style={[a.gap_md]}>
      <Toggle.Group
        type="radio"
        label={l`Poll options`}
        disabled={!canVote || isVotePending}
        values={votedOption === undefined ? [] : [String(votedOption)]}
        onChange={([value]) => onVote?.(Number(value))}>
        <View style={[a.gap_sm]}>
          {poll.options.map(option => {
            const isMine = option.index === votedOption
            return (
              <Toggle.Item
                key={option.index}
                name={String(option.index)}
                hitSlop={ROW_HITSLOP}
                label={canVote ? l`Vote for ${option.text}` : option.text}>
                {({focused}) => (
                  <View
                    style={[
                      a.flex_1,
                      a.flex_row,
                      a.align_center,
                      a.gap_md,
                      a.px_md,
                      a.py_sm,
                      a.rounded_md,
                      {minHeight: ROW_HEIGHT, borderWidth: 1},
                      canVote
                        ? {
                            backgroundColor: t.atoms.bg.backgroundColor,
                            borderColor: t.palette.contrast_800,
                          }
                        : {
                            backgroundColor:
                              t.atoms.bg_contrast_25.backgroundColor,
                            borderColor: isMine
                              ? t.palette.contrast_800
                              : 'transparent',
                          },
                      // Clicking a row focuses it on web, so only style focus while it can vote
                      focused &&
                        canVote && {
                          backgroundColor: t.palette.primary_25,
                          borderColor: t.palette.primary_500,
                        },
                    ]}>
                    {isMine && (
                      <View
                        style={[
                          a.align_center,
                          a.justify_center,
                          a.rounded_full,
                          {
                            width: 20,
                            height: 20,
                            backgroundColor: t.palette.contrast_800,
                          },
                        ]}>
                        <CheckIcon
                          size="xs"
                          fill={t.atoms.bg.backgroundColor}
                        />
                      </View>
                    )}
                    <Text
                      emoji
                      numberOfLines={2}
                      style={[
                        a.flex_1,
                        a.text_md,
                        (canVote || isMine) && a.font_semi_bold,
                        {
                          color: canVote
                            ? t.palette.contrast_800
                            : t.atoms.text.color,
                        },
                      ]}>
                      {option.text}
                    </Text>
                  </View>
                )}
              </Toggle.Item>
            )
          })}
        </View>
      </Toggle.Group>

      <View style={[a.flex_row, a.align_center, a.justify_between]}>
        <Text style={[a.text_sm, t.atoms.text_contrast_medium]}>
          {plural(poll.totalVotes, {
            one: `${formattedVotes} vote`,
            other: `${formattedVotes} votes`,
          })}
          {' · '}
          {isEnded ? <Trans>Final results</Trans> : formatTimeLeft(msLeft)}
        </Text>
        {poll.viewer.isCreator && !isEnded && onClosePoll && (
          <Button
            testID="closePollBtn"
            label={l`Close poll`}
            accessibilityHint={l`Ends voting now and shows the final results`}
            size="tiny"
            variant="ghost"
            color="secondary"
            onPress={() => closePromptControl.open()}>
            <ButtonText>
              <Trans>Close poll</Trans>
            </ButtonText>
          </Button>
        )}
      </View>

      <Prompt.Basic
        control={closePromptControl}
        title={l`Close poll?`}
        description={l`No one will be able to vote once it’s closed. Everyone will be able to see the final results.`}
        confirmButtonCta={l`Close poll`}
        confirmButtonColor="negative"
        onConfirm={() => onClosePoll?.()}
      />
    </View>
  )
}

function formatTimeLeft(msLeft: number) {
  const hoursLeft = Math.floor(msLeft / (60 * 60 * 1000))
  if (hoursLeft >= 24) {
    const daysLeft = Math.floor(hoursLeft / 24)
    return plural(daysLeft, {one: '# day left', other: '# days left'})
  }
  if (hoursLeft >= 1) {
    return plural(hoursLeft, {one: '# hour left', other: '# hours left'})
  }
  return <Trans>Less than an hour left</Trans>
}
