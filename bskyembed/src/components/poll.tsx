import {h} from 'preact'

import {Link} from '#/components/link'
import {prettyNumber} from '#/util/pretty-number'

/**
 * Local stand-in for `app.bsky.embed.poll#view` until the poll lexicon lands.
 * Embeds are always signed out, so there is no viewer state.
 */
export type PollView = {
  /** In the creator's chosen order. */
  options: {text: string; voteCount: number}[]
  totalVotes: number
  /** When voting is scheduled to close. */
  endsAt: string
  /** Set when the creator closed the poll before `endsAt`. */
  closedAt?: string
  /** Color theme name; unknown names show the default look. */
  theme?: string
}

/**
 * Read-only poll results. Embeds are signed out, so an open poll links to the
 * post to vote.
 */
export function PollEmbed({poll, href}: {poll: PollView; href: string}) {
  const isEnded = !!poll.closedAt || Date.parse(poll.endsAt) <= Date.now()
  const percents = getVotePercents(poll.options.map(o => o.voteCount))
  const fill = getFillColors(poll.theme)

  return (
    <div className="flex flex-col gap-3">
      <ul className="flex flex-col gap-2">
        {poll.options.map((option, i) => (
          <li
            key={i}
            className="relative overflow-hidden rounded-lg border dark:border-slate-600"
            style={
              fill && {
                '--poll-fill': fill.light,
                '--poll-fill-dark': fill.dark,
              }
            }>
            <div
              className={`absolute inset-y-0 left-0 ${
                fill
                  ? 'bg-[var(--poll-fill)] dark:bg-[var(--poll-fill-dark)]'
                  : 'bg-slate-100 dark:bg-slate-800'
              }`}
              style={{width: `${percents[i]}%`}}
            />
            <div className="relative flex items-center gap-3 py-2.5 pl-3 pr-4">
              <p className="flex-1 min-w-0 line-clamp-2 leading-snug">
                {option.text}
              </p>
              <p className="text-sm tabular-nums text-textLight dark:text-textDimmed">
                {percents[i]}%
              </p>
            </div>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm text-textLight dark:text-textDimmed">
          {prettyNumber(poll.totalVotes)}{' '}
          {poll.totalVotes === 1 ? 'vote' : 'votes'} ·{' '}
          {isEnded ? 'Final results' : formatTimeLeft(poll.endsAt)}
        </p>
        {!isEnded && (
          <Link
            href={href}
            className="shrink-0 rounded-full bg-brand px-3 py-1 text-sm font-semibold text-white hover:bg-brandLighten">
            Vote on Bluesky
          </Link>
        )}
      </div>
    </div>
  )
}

function formatTimeLeft(endsAt: string) {
  const hoursLeft = Math.floor((Date.parse(endsAt) - Date.now()) / 3_600_000)
  if (hoursLeft >= 24) {
    const daysLeft = Math.floor(hoursLeft / 24)
    return daysLeft === 1 ? '1 day left' : `${daysLeft} days left`
  }
  if (hoursLeft >= 1) {
    return hoursLeft === 1 ? '1 hour left' : `${hoursLeft} hours left`
  }
  return 'Less than an hour left'
}

/**
 * Results fill for a theme, or `undefined` for the default look. Light mode
 * uses the theme's tint; dark mode uses a faint wash of its strong color over
 * the black background, matching the app's poll card.
 */
function getFillColors(theme: string | undefined) {
  const colors =
    theme && Object.hasOwn(POLL_THEME_COLORS, theme)
      ? POLL_THEME_COLORS[theme]
      : undefined
  if (!colors) return
  return {
    light: colors.tint,
    dark: compositeColor(colors.strong, 0.16, '#000000'),
  }
}

// from #/features/polls/themes.ts
const POLL_THEME_COLORS: Record<string, {strong: string; tint: string}> = {
  red: {strong: '#F2224C', tint: '#FBE8EA'},
  pink: {strong: '#EC4899', tint: '#FBEBF3'},
  orange: {strong: '#F26022', tint: '#FBEDE7'},
  green: {strong: '#09B35E', tint: '#EAF6ED'},
  blue: {strong: '#006AFF', tint: '#E6EDFE'},
  purple: {strong: '#8679FC', tint: '#F0EFFE'},
}

// from #/features/polls/themes.ts
function compositeColor(fg: string, alpha: number, bg: string) {
  const toRgb = (hex: string) => {
    const n = parseInt(hex.slice(1), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const b = toRgb(bg)
  return (
    '#' +
    toRgb(fg)
      .map((c, i) =>
        Math.round(c * alpha + b[i] * (1 - alpha))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

// from #/features/polls/util.ts
function getVotePercents(counts: number[]): number[] {
  const total = counts.reduce((sum, count) => sum + count, 0)
  if (total === 0) return counts.map(() => 0)
  const exact = counts.map(count => (count / total) * 100)
  const percents = exact.map(Math.floor)
  let remaining = 100 - percents.reduce((sum, percent) => sum + percent, 0)
  const byRemainder = counts
    .map((_, i) => i)
    .sort((a, b) => exact[b] - percents[b] - (exact[a] - percents[a]))
  for (const i of byRemainder) {
    if (remaining <= 0) break
    percents[i]++
    remaining--
  }
  return percents
}
