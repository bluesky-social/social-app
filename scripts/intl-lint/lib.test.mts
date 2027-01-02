import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import {classify, formatReport, type Issue, runEloqnt} from './lib.mts'

/*
 * Runs the real eloqnt, because breaksDisplay() tells the kinds of
 * `inconsistent-args` apart by message text, which an eloqnt upgrade could
 * change.
 */
test('classifies real eloqnt output', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'intl-lint-'))
  try {
    const messages: [string, string][] = [
      ['{count, plural, one {{0} item} other {{1} items}}', '{count, plural, other {{1}件}}'],
      ['{count, plural, one {# day} =0 {today} other {# days}}', '{count, plural, other {#日}}'],
      ['Hello {name}', 'こんにちは {nom}'],
      ['Bye {name}', 'さようなら {name} {extra}'],
      ['Welcome {name}', 'ようこそ {name'],
      ['{count, plural, one {# post} other {# posts}}', '{count, plural, one {#件}}'],
      ['Untranslated', ''],
    ]
    await writePo(dir, 'en', messages.map(([id]) => [id, id]))
    await writePo(dir, 'ja', messages)
    const config = path.join(dir, 'config.ts')
    await fs.writeFile(
      config,
      `export default {messages: {path: './locales/{locale}/messages', locales: 'infer', sourceLocale: 'en', format: 'po'}}\n`,
    )

    const {errors, warnings, ignored} = classify(await runEloqnt({config}))

    assert.deepEqual(errors.map(i => [i.rule, i.key]).sort(), [
      ['inconsistent-args', 'Bye {name}'],
      ['inconsistent-args', 'Hello {name}'],
      ['inconsistent-args', 'Welcome {name}'],
        ['missing-other-case', '{count, plural, one {# post} other {# posts}}'],
    ])
    assert.deepEqual(warnings.map(i => [i.rule, i.key]).sort(), [
      ['inconsistent-args', '{count, plural, one {{0} item} other {{1} items}}'],
      ['inconsistent-exact-plurals', '{count, plural, one {# day} =0 {today} other {# days}}'],
      ['unreachable-plural-case', '{count, plural, one {# post} other {# posts}}'],
    ])
    assert.equal(ignored, 1)
  } finally {
    await fs.rm(dir, {recursive: true, force: true})
  }
})

test('formatReport groups by locale and survives backticks', () => {
  const report = formatReport([
    issue({locale: 'ko', key: 'a `b`', targetMessage: 'c'}),
    issue({locale: 'ja', key: 'd', targetMessage: 'e'}),
  ])
  assert.ok(report.indexOf('**ja**') < report.indexOf('**ko**'))
  assert.ok(report.includes('`` a `b` ``'))
})

test('formatReport stays under the comment size limit', () => {
  const report = formatReport(
    Array.from({length: 2000}, (_, n) =>
      issue({key: `${'x'.repeat(50)} ${n}`, targetMessage: 'y'.repeat(50)}),
    ),
  )
  assert.ok(report.length < 65_536)
  assert.match(report, /…and \d+ more/)
})

function issue(overrides: Partial<Issue>): Issue {
  return {
    rule: 'inconsistent-args',
    severity: 'error',
    locale: 'ja',
    key: 'key',
    message: 'Missing ICU argument: {0}',
    ...overrides,
  }
}

async function writePo(dir: string, locale: string, messages: [string, string][]) {
  const file = path.join(dir, 'locales', locale, 'messages.po')
  await fs.mkdir(path.dirname(file), {recursive: true})
  const entries = messages.map(
    ([id, str]) => `msgid ${JSON.stringify(id)}\nmsgstr ${JSON.stringify(str)}\n`,
  )
  await fs.writeFile(
    file,
    [`msgid ""\nmsgstr ""\n"Language: ${locale}\\n"\n`, ...entries].join('\n'),
  )
}
