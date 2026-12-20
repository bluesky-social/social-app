import {useState} from 'react'
import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {H3, Text} from '#/components/Typography'
import {PollCard} from '#/features/polls/PollCard'
import {POLL_THEMES} from '#/features/polls/themes'
import {type PollView} from '#/features/polls/types'

const HOUR = 60 * 60 * 1000
/** Keeps fixture end times clear of the countdown's rounding down. */
const MARGIN = 30 * 60 * 1000

function fromNow(ms: number) {
  return new Date(Date.now() + ms).toISOString()
}

function makePoll({
  options = [
    ['Cats', 512],
    ['Dogs', 389],
    ['Both', 201],
    ['Neither', 132],
  ],
  viewer,
  ...rest
}: Partial<Omit<PollView, 'options' | 'totalVotes'>> & {
  /** Each option's text and vote count; the total is their sum. */
  options?: [text: string, voteCount: number][]
} = {}): PollView {
  return {
    uri: 'at://did:plc:storybook/poll/1',
    options: options.map(([text, voteCount], index) => ({
      index,
      text,
      voteCount,
    })),
    totalVotes: options.reduce((sum, [, count]) => sum + count, 0),
    endsAt: fromNow(2 * 24 * HOUR + MARGIN),
    ...rest,
    viewer: {isCreator: false, ...viewer},
  }
}

const longOptions: [string, number][] = [
  ['A much longer option that wraps onto a second line 🎉', 48],
  ['Yes', 21],
  ['مرحبا بالعالم', 13],
  [
    'Another very long option that has to be cut off after two lines of text so it fits',
    9,
  ],
  ['No', 6],
  ['Maybe', 3],
]

const states: {name: string; description: string; poll: PollView}[] = [
  {
    name: 'Before vote',
    description:
      'A viewer who hasn’t voted, on an open poll. Results are hidden.',
    poll: makePoll(),
  },
  {
    name: 'Voted',
    description:
      'A viewer who voted for “Dogs”, seeing the results while the poll is open.',
    poll: makePoll({viewer: {isCreator: false, votedOption: 1}}),
  },
  {
    name: 'Ended',
    description:
      'Voting has closed, for a viewer who didn’t vote. Everyone sees the final results.',
    poll: makePoll({
      options: [
        ['Cats', 18934],
        ['Dogs', 15211],
        ['Both', 7402],
        ['Neither', 4131],
      ],
      endsAt: fromNow(-HOUR),
    }),
  },
  {
    name: 'Ended, voted',
    description: 'Voting has closed, for a viewer who voted for “Cats”.',
    poll: makePoll({
      endsAt: fromNow(-HOUR),
      viewer: {isCreator: false, votedOption: 0},
    }),
  },
  {
    name: 'Creator, open',
    description:
      'The creator viewing their own open poll. Creators can’t vote, see the results, and can close the poll early.',
    poll: makePoll({
      options: [
        ['Cats', 41],
        ['Dogs', 27],
        ['Both', 12],
        ['Neither', 7],
      ],
      endsAt: fromNow(5 * HOUR + MARGIN),
      viewer: {isCreator: true},
    }),
  },
  {
    name: 'Creator, no votes yet',
    description: 'The creator’s open poll before anyone has voted.',
    poll: makePoll({
      options: [
        ['Cats', 0],
        ['Dogs', 0],
        ['Both', 0],
        ['Neither', 0],
      ],
      viewer: {isCreator: true},
    }),
  },
  {
    name: 'Rounding',
    description:
      'A three-way tie shows 34%, 33% and 33%, so the results always total 100%.',
    poll: makePoll({
      options: [
        ['Cats', 1],
        ['Dogs', 1],
        ['Both', 1],
      ],
      endsAt: fromNow(-HOUR),
    }),
  },
  {
    name: 'Long options',
    description: 'Wrapping, emoji and right-to-left text, before vote.',
    poll: makePoll({options: longOptions}),
  },
  {
    name: 'Long options, results',
    description:
      'Wrapping, emoji and right-to-left text in results, for a viewer who voted for the first option.',
    poll: makePoll({
      options: longOptions,
      viewer: {isCreator: false, votedOption: 0},
    }),
  },
]

/**
 * Every poll card state, each fixed to its fixture: tapping does nothing, so
 * a card never drifts from its label. Only the live cases change: one when you
 * vote, and one on its own when the poll ends.
 */
export function PollCardStorybook() {
  // A minute from when the story opens, not from when this module loaded
  const [endingSoon] = useState(() =>
    makePoll({
      options: [
        ['Cats', 2],
        ['Dogs', 1],
        ['Both', 0],
        ['Neither', 0],
      ],
      endsAt: fromNow(60 * 1000),
    }),
  )
  return (
    <View style={[a.gap_xl]}>
      {states.map(s => (
        <PollState key={s.name} {...s} />
      ))}
      {POLL_THEMES.map(theme => (
        <ThemeState key={theme} theme={theme} />
      ))}
      <PollState
        name="Theme: unknown"
        description="A theme name this client doesn’t know, e.g. from a newer client. It shows the default look."
        poll={makePoll({
          theme: 'teal',
          viewer: {isCreator: false, votedOption: 1},
        })}
      />
      <LiveVote />
      <PollState
        name="Live: ends a minute after opening"
        description="Starts as “Less than an hour left” and switches to the final results within a minute of the poll ending, without a refresh."
        poll={endingSoon}
      />
    </View>
  )
}

/** A theme before and after voting, so both outlines and fills show. */
function ThemeState({theme}: {theme: string}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.gap_md,
        a.p_lg,
        a.border,
        a.rounded_md,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.gap_xs]}>
        <H3>{`Theme: ${theme}`}</H3>
        <Text style={[t.atoms.text_contrast_medium]}>
          Before vote, then for a viewer who voted for “Dogs”.
        </Text>
      </View>
      <PollCard poll={makePoll({theme})} onVote={() => {}} />
      <PollCard
        poll={makePoll({theme, viewer: {isCreator: false, votedOption: 1}})}
        onVote={() => {}}
      />
    </View>
  )
}

function LiveVote() {
  const [poll, setPoll] = useState(() => makePoll())
  // Remounts the card, so the next vote animates again
  const [round, setRound] = useState(0)
  const onVote = (option: number) =>
    setPoll(p => ({
      ...p,
      options: p.options.map(o =>
        o.index === option ? {...o, voteCount: o.voteCount + 1} : o,
      ),
      totalVotes: p.totalVotes + 1,
      viewer: {...p.viewer, votedOption: option},
    }))
  return (
    <PollState
      key={round}
      name="Live: vote"
      description="Tap an option to vote. The results fill in from empty, or appear at once with reduced motion."
      poll={poll}
      onVote={onVote}>
      <Button
        label="Reset"
        size="small"
        color="secondary"
        onPress={() => {
          setPoll(makePoll())
          setRound(r => r + 1)
        }}>
        <ButtonText>Reset</ButtonText>
      </Button>
    </PollState>
  )
}

function PollState({
  name,
  description,
  poll,
  onVote = () => {},
  children,
}: {
  name: string
  description: string
  poll: PollView
  onVote?: (option: number) => void
  children?: React.ReactNode
}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.gap_md,
        a.p_lg,
        a.border,
        a.rounded_md,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.gap_xs]}>
        <H3>{name}</H3>
        <Text style={[t.atoms.text_contrast_medium]}>{description}</Text>
      </View>
      <PollCard poll={poll} onVote={onVote} onClosePoll={() => {}} />
      {children}
    </View>
  )
}
