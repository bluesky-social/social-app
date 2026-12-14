import {nanoid} from 'nanoid/non-secure'

export const POLL_MIN_OPTIONS = 2
export const POLL_MAX_OPTIONS = 6
export const POLL_OPTION_MAX_GRAPHEMES = 25

export type PollOptionDraft = {
  id: string
  text: string
}

/**
 * Poll state held in the composer until the post is published.
 */
export type PollDraft = {
  options: PollOptionDraft[]
}

function createOption(): PollOptionDraft {
  return {id: nanoid(), text: ''}
}

export function createPollDraft(): PollDraft {
  return {options: Array.from({length: POLL_MIN_OPTIONS}, createOption)}
}

export function addPollOption(poll: PollDraft): PollDraft {
  if (poll.options.length >= POLL_MAX_OPTIONS) return poll
  return {options: [...poll.options, createOption()]}
}

export function removePollOption(poll: PollDraft, id: string): PollDraft {
  if (poll.options.length <= POLL_MIN_OPTIONS) return poll
  return {options: poll.options.filter(o => o.id !== id)}
}

export function updatePollOption(
  poll: PollDraft,
  id: string,
  text: string,
): PollDraft {
  return {
    options: poll.options.map(o => (o.id === id ? {...o, text} : o)),
  }
}

/**
 * Options missing from `ids` keep their place at the end, since a drag can
 * commit after an option was added or removed.
 */
export function reorderPollOptions(poll: PollDraft, ids: string[]): PollDraft {
  const byId = new Map(poll.options.map(o => [o.id, o]))
  const listed = new Set(ids)
  return {
    options: [
      ...ids.flatMap(id => byId.get(id) ?? []),
      ...poll.options.filter(o => !listed.has(o.id)),
    ],
  }
}

/** Whitespace and characters that render as nothing, e.g. zero-width spaces */
const INVISIBLE_RE = /[\s\p{Default_Ignorable_Code_Point}]/gu

export function hasVisibleText(text: string) {
  return text.replace(INVISIBLE_RE, '').length > 0
}

export function hasPollContent(poll: PollDraft) {
  return poll.options.some(o => hasVisibleText(o.text))
}

/**
 * Every option needs visible text. Options may repeat. The question is the
 * post's text, which the composer checks separately.
 */
export function isPollValid(poll: PollDraft) {
  return poll.options.every(o => hasVisibleText(o.text))
}
