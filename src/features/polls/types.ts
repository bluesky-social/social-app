/**
 * Local stand-in for the appview's poll view until the poll lexicon lands.
 */
export type PollView = {
  uri: string
  /** In the creator's chosen order. */
  options: PollOptionView[]
  totalVotes: number
  /** When voting is scheduled to close. */
  endsAt: string
  /** Set when the creator closed the poll before `endsAt`. */
  closedAt?: string
  /** Color theme name; unknown names show the default look. */
  theme?: string
  viewer: {
    /** Index of the option the viewer voted for, if any. */
    votedOption?: number
    isCreator: boolean
  }
}

export type PollOptionView = {
  /** Stable option identifier. */
  index: number
  text: string
  voteCount: number
}
