#!/usr/bin/env node

import fs from 'node:fs/promises'
import {parseArgs} from 'node:util'

import {classify, formatReport, type Issue, runEloqnt} from './lib.mts'

const {values} = parseArgs({
  options: {
    config: {type: 'string'},
    // Markdown summary of the warnings, written only when there are some
    report: {type: 'string'},
  },
})

const {errors, warnings, ignored} = classify(
  await runEloqnt({config: values.config}),
)

for (const issue of errors) print('error', issue)
for (const issue of warnings) print('warning', issue)

if (values.report) {
  if (warnings.length > 0) {
    await fs.writeFile(values.report, formatReport(warnings))
  } else {
    await fs.rm(values.report, {force: true})
  }
}

// Lets CI tell a finished run apart from a crash before the report was written
if (process.env.GITHUB_OUTPUT) {
  await fs.appendFile(process.env.GITHUB_OUTPUT, 'completed=true\n')
}

console.log(
  `\n${errors.length} errors, ${warnings.length} warnings that don’t break display` +
    ` (${ignored} missing or superfluous translations not shown, see \`pnpm intl:lint:full\`)`,
)
if (errors.length > 0) process.exitCode = 1

function print(level: 'error' | 'warning', issue: Issue) {
  const text = `[${issue.locale}] "${issue.key}": ${issue.message}`
  if (process.env.GITHUB_ACTIONS) {
    const props = [
      issue.location && `file=${escapeProperty(issue.location.file)}`,
      `title=${escapeProperty(issue.rule)}`,
    ].filter(Boolean)
    console.log(`::${level} ${props.join(',')}::${escapeData(text)}`)
  } else {
    console.log(`${level === 'error' ? '✗' : '!'} ${text} (${issue.rule})`)
  }
}

function escapeData(s: string) {
  return s.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A')
}

function escapeProperty(s: string) {
  return escapeData(s).replace(/:/g, '%3A').replace(/,/g, '%2C')
}
