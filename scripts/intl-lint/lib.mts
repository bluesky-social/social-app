import {execFile} from 'node:child_process'
import path from 'node:path'
import {promisify} from 'node:util'

export type Issue = {
  rule: string
  severity: 'error' | 'warning'
  locale: string
  key: string
  message: string
  targetMessage?: string
  location?: {file: string}
}

export const repoRoot = path.resolve(import.meta.dirname, '../..')

export async function runEloqnt({config}: {config?: string} = {}) {
  const args = ['lint', '--json']
  if (config) args.push('--config', config)
  try {
    const {stdout} = await promisify(execFile)(
      path.join(repoRoot, 'node_modules/.bin/eloqnt'),
      args,
      // One `missing-translation` issue per untranslated string per locale
      {cwd: repoRoot, maxBuffer: 1024 * 1024 * 1024},
    )
    return JSON.parse(stdout) as Issue[]
  } catch (e) {
    // eloqnt exits non-zero when it finds errors, but still prints the JSON
    const stdout = (e as {stdout?: string}).stdout
    if (stdout?.trimStart().startsWith('[')) return JSON.parse(stdout) as Issue[]
    throw e
  }
}

/*
 * The full rule set stays in .eloqnt/config.ts, so `intl:lint:full` reports
 * everything a translator should fix. Here we decide which of eloqnt's errors
 * are worth failing CI over: only those that break the rendered string.
 */
export function breaksDisplay(issue: Issue) {
  switch (issue.rule) {
    case 'inconsistent-args':
      /*
       * eloqnt reports broken ICU syntax, arguments that aren't in the source
       * and arguments the translation leaves out under one rule. Only the last
       * still renders: often it's deliberate, e.g. ja has no `one` case, so
       * `one {{0} x} other {{1} x}` becomes `other {{1} x}`.
       */
      return !issue.message.startsWith('Missing ICU argument')
    case 'inconsistent-exact-plurals':
      // A missing or extra `=0` case falls back to the plural category
      return false
    case 'unreachable-plural-case':
    case 'superfluous-key':
      return false
    default:
      return true
  }
}

export function classify(issues: Issue[]) {
  const errors: Issue[] = []
  const warnings: Issue[] = []
  let ignored = 0
  for (const issue of issues) {
    if (issue.severity !== 'error') ignored++
    else if (breaksDisplay(issue)) errors.push(issue)
    else warnings.push(issue)
  }
  return {errors, warnings, ignored}
}

const MAX_COMMENT_LENGTH = 60_000

export function formatReport(warnings: Issue[]) {
  const lines = [
    '### Translation warnings',
    '',
    warnings.length === 1
      ? 'This translation has a problem that doesn’t break how the string renders, so the check still passes. It’s worth fixing in Crowdin.'
      : `These ${warnings.length} translations have problems that don’t break how the strings render, so the check still passes. They’re worth fixing in Crowdin.`,
  ]
  const byLocale = Object.groupBy(warnings, issue => issue.locale)
  let length = lines.join('\n').length
  let shown = 0
  for (const [locale, issues = []] of Object.entries(byLocale).sort()) {
    const section = ['', `**${locale}**`, '']
    for (const issue of issues) {
      const line = `- ${code(issue.key)} → ${code(issue.targetMessage ?? '')}: ${issue.message} (\`${issue.rule}\`)`
      if (length + section.join('\n').length + line.length > MAX_COMMENT_LENGTH)
        break
      section.push(line)
      shown++
    }
    if (section.length > 3) {
      lines.push(...section)
      length += section.join('\n').length
    }
  }
  if (shown < warnings.length) {
    lines.push('', `…and ${warnings.length - shown} more. Run \`pnpm intl:lint\` to see them all.`)
  }
  return lines.join('\n') + '\n'
}

function code(text: string) {
  const longestRun = Math.max(0, ...(text.match(/`+/g) ?? []).map(r => r.length))
  const fence = '`'.repeat(longestRun + 1)
  const pad = text.startsWith('`') || text.endsWith('`') ? ' ' : ''
  return `${fence}${pad}${text.replace(/\s*\n\s*/g, ' ')}${pad}${fence}`
}
