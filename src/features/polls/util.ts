/**
 * Each option's whole-number share of the votes. Rounds by largest remainder
 * so the shares always total 100%. Exact ties go to the earlier option, but
 * floating-point error can decide near-ties, e.g. [1, 4, 1] gives 17, 66, 17.
 */
export function getVotePercents(counts: number[]): number[] {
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
