import {useState} from 'react'
import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {H3, Text} from '#/components/Typography'
import {PollCard} from '#/features/polls/PollCard'
import {type PollView} from '#/features/polls/types'

const HOUR = 60 * 60 * 1000
/** Keeps fixture end times clear of the countdown's rounding down. */
const MARGIN = 30 * 60 * 1000

function fromNow(ms: number) {
  return new Date(Date.now() + ms).toISOString()
}

function makePoll(
  overrides: Partial<PollView> & {texts?: string[]} = {},
): PollView {
  const {
    texts = ['Cats', 'Dogs', 'Both', 'Neither'],
    viewer,
    ...rest
  } = overrides
  return {
    uri: 'at://did:plc:storybook/poll/1',
    options: texts.map((text, index) => ({index, text})),
    totalVotes: 1234,
    endsAt: fromNow(2 * 24 * HOUR + MARGIN),
    ...rest,
    viewer: {isCreator: false, ...viewer},
  }
}

const states: {name: string; description: string; poll: PollView}[] = [
  {
    name: 'Before vote',
    description: 'A viewer who hasn’t voted, on an open poll.',
    poll: makePoll(),
  },
  {
    name: 'Voted',
    description: 'A viewer who voted for “Dogs”.',
    poll: makePoll({viewer: {isCreator: false, votedOption: 1}}),
  },
  {
    name: 'Ended',
    description: 'Voting has closed.',
    poll: makePoll({totalVotes: 45678, endsAt: fromNow(-HOUR)}),
  },
  {
    name: 'Creator, open',
    description:
      'The creator viewing their own open poll. Creators can’t vote, and can close the poll early.',
    poll: makePoll({
      totalVotes: 87,
      endsAt: fromNow(5 * HOUR + MARGIN),
      viewer: {isCreator: true},
    }),
  },
  {
    name: 'Long options',
    description: 'Wrapping, emoji and right-to-left text, before vote.',
    poll: makePoll({
      texts: [
        'A much longer option that wraps onto a second line 🎉',
        'Yes',
        'مرحبا بالعالم',
        'Another very long option that has to be cut off after two lines of text so it fits',
        'No',
        'Maybe',
      ],
    }),
  },
]

/**
 * Every poll card state, each fixed to its fixture: tapping does nothing, so
 * a card never drifts from its label. Only the live case changes, on its own,
 * to show the switch to ended.
 */
export function PollCardStorybook() {
  // A minute from when the story opens, not from when this module loaded
  const [endingSoon] = useState(() =>
    makePoll({totalVotes: 3, endsAt: fromNow(60 * 1000)}),
  )
  return (
    <View style={[a.gap_xl]}>
      {states.map(s => (
        <PollState key={s.name} {...s} />
      ))}
      <PollState
        name="Live: ends a minute after opening"
        description="Starts as “Less than an hour left” and switches to ended within a minute of the poll ending, without a refresh."
        poll={endingSoon}
      />
    </View>
  )
}

function PollState({
  name,
  description,
  poll,
}: {
  name: string
  description: string
  poll: PollView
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
      <PollCard poll={poll} onVote={() => {}} onClosePoll={() => {}} />
    </View>
  )
}
