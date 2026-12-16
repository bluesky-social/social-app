import {useState} from 'react'
import {View} from 'react-native'
import Animated, {useReducedMotion} from 'react-native-reanimated'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {createHitslop} from '#/lib/constants'
import {isRTLText} from '#/lib/strings/text-direction'
import {useTickEveryMinute} from '#/state/shell'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Toggle from '#/components/forms/Toggle'
import * as Prompt from '#/components/Prompt'
import {Text} from '#/components/Typography'
import {
  compositeColor,
  getPollThemeColors,
  getPollThemeShades,
} from '#/features/polls/themes'
import {type PollView} from '#/features/polls/types'
import {getVotePercents} from '#/features/polls/util'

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
const BORDER_WIDTH = 1
/**
 * A CSS animation rather than a worklet, so it also runs where the card is
 * loaded lazily, e.g. Storybook: worklets in lazy chunks aren't in the UI
 * runtime's bundle.
 */
const FILL_GROW = {from: {width: '0%'}}

/**
 * Text-only poll shown under a post. Tapping an option votes at once, and
 * votes are final. Creators can't vote in their own polls. Results show once
 * the viewer can't vote: after voting, to the creator, and when it ends.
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
  const percents = getVotePercents(poll.options.map(o => o.voteCount))
  // The fill grows only right after voting, not every time results show
  const [justVoted, setJustVoted] = useState(false)
  const colors = usePollColors(poll.theme)

  return (
    <View testID="pollCard" style={[a.gap_md]}>
      <Toggle.Group
        type="radio"
        label={l`Poll options`}
        disabled={!canVote || isVotePending}
        values={votedOption === undefined ? [] : [String(votedOption)]}
        onChange={([value]) => {
          setJustVoted(true)
          onVote?.(Number(value))
        }}>
        <View style={[a.gap_sm]}>
          {poll.options.map((option, i) => {
            const percent = percents[i]
            const percentLabel = i18n.number(percent / 100, {style: 'percent'})
            return (
              <Toggle.Item
                key={option.index}
                name={String(option.index)}
                hitSlop={ROW_HITSLOP}
                label={
                  canVote
                    ? l`Vote for ${option.text}`
                    : l({
                        message: plural(option.voteCount, {
                          one: `${option.text}, ${percentLabel}, # vote`,
                          other: `${option.text}, ${percentLabel}, # votes`,
                        }),
                        comment:
                          'Poll option, its share of the votes, and its vote count, e.g. “Dogs, 42%, 389 votes”',
                      })
                }>
                {({focused}) =>
                  canVote ? (
                    <View
                      style={[
                        a.flex_1,
                        a.flex_row,
                        a.align_center,
                        a.px_md,
                        a.py_sm,
                        a.rounded_md,
                        t.atoms.bg,
                        {
                          minHeight: ROW_HEIGHT,
                          borderWidth: BORDER_WIDTH,
                          borderColor: colors.line,
                        },
                        focused && {
                          backgroundColor: t.palette.primary_25,
                          borderColor: t.palette.primary_500,
                        },
                      ]}>
                      <Text
                        emoji
                        numberOfLines={2}
                        style={[
                          a.flex_1,
                          a.text_md,
                          a.font_semi_bold,
                          {color: colors.line},
                          isRTLText(option.text) && a.text_right,
                        ]}>
                        {option.text}
                      </Text>
                    </View>
                  ) : (
                    <ResultRow
                      text={option.text}
                      percent={percent}
                      percentLabel={percentLabel}
                      isMine={option.index === votedOption}
                      colors={colors}
                      // A failed vote clears votedOption, so it can't animate later
                      animate={justVoted && votedOption !== undefined}
                    />
                  )
                }
              </Toggle.Item>
            )
          })}
        </View>
      </Toggle.Group>

      {/* At large text sizes, Close poll wraps below rather than squeezing the text */}
      <View
        style={[
          a.flex_row,
          a.flex_wrap,
          a.align_center,
          a.justify_between,
          a.gap_sm,
        ]}>
        <Text style={[a.flex_shrink, a.text_sm, t.atoms.text_contrast_medium]}>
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
            // Cancels the label's padding, so it lines up with the card's edge
            style={{marginHorizontal: -10}}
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

/**
 * The card's colors for its theme. The card itself stays neutral; the theme
 * shows on the options and results.
 */
function usePollColors(theme: string | undefined) {
  const t = useTheme()
  const isLight = t.name === 'light'
  const themeColors = getPollThemeColors(theme)
  const shades = themeColors && getPollThemeShades(themeColors, isLight)
  return {
    /** Option outlines and text, and the viewer's percentage. */
    line: shades?.line ?? t.palette.contrast_800,
    /** The viewer's vote. */
    mineFill: shades?.fill ?? t.palette.contrast_800,
    /** Text on `mineFill`. */
    onMineFill: themeColors ? t.palette.white : t.atoms.bg.backgroundColor,
    /**
     * Other options' share. The pastel tints suit light mode; darker modes use
     * a faint wash of the color, so text on it stays readable.
     */
    otherFill: themeColors
      ? isLight
        ? themeColors.tint
        : compositeColor(themeColors.strong, 0.16, t.atoms.bg.backgroundColor)
      : t.atoms.bg_contrast_50.backgroundColor,
  }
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

/**
 * The option's share fills the row from the left. The content is drawn twice,
 * once on the row and once clipped inside the fill, so the text changes color
 * exactly where the fill ends.
 */
function ResultRow({
  text,
  percent,
  percentLabel,
  isMine,
  colors,
  animate,
}: {
  text: string
  percent: number
  percentLabel: string
  /** The viewer's own vote, drawn in the strong fill. */
  isMine: boolean
  colors: ReturnType<typeof usePollColors>
  /** Grow the fill from empty when the row appears. */
  animate: boolean
}) {
  const t = useTheme()
  const [width, setWidth] = useState(0)
  const reducedMotion = useReducedMotion()

  const renderContent = (onFill: boolean) => {
    const textColor = isMine
      ? onFill
        ? colors.onMineFill
        : t.atoms.text.color
      : t.atoms.text_contrast_medium.color
    return (
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.gap_md,
          a.pl_md,
          a.pr_lg,
          a.py_sm,
          {minHeight: ROW_HEIGHT - BORDER_WIDTH * 2},
        ]}>
        <Text
          emoji
          numberOfLines={2}
          style={[
            a.flex_1,
            a.text_md,
            isMine && a.font_semi_bold,
            {color: textColor},
            isRTLText(text) && a.text_right,
          ]}>
          {text}
        </Text>
        <Text
          style={[
            a.text_sm,
            isMine && a.font_bold,
            {
              color: isMine && !onFill ? colors.line : textColor,
              fontVariant: ['tabular-nums'],
            },
          ]}>
          {percentLabel}
        </Text>
      </View>
    )
  }

  return (
    <View
      onLayout={e => setWidth(e.nativeEvent.layout.width)}
      style={[
        a.flex_1,
        a.overflow_hidden,
        a.rounded_md,
        t.atoms.bg,
        t.atoms.border_contrast_low,
        {borderWidth: BORDER_WIDTH},
      ]}>
      {renderContent(false)}
      <Animated.View
        style={[
          a.absolute,
          a.overflow_hidden,
          {
            top: 0,
            bottom: 0,
            left: 0,
            width: `${percent}%`,
            backgroundColor: isMine ? colors.mineFill : colors.otherFill,
          },
          animate &&
            !reducedMotion && {
              animationName: FILL_GROW,
              animationDuration: '600ms',
              animationTimingFunction: 'ease-out',
            },
        ]}>
        {/* Full row width, so this copy lines up with the one underneath */}
        <View style={{width: Math.max(0, width - BORDER_WIDTH * 2)}}>
          {renderContent(true)}
        </View>
      </Animated.View>
    </View>
  )
}
