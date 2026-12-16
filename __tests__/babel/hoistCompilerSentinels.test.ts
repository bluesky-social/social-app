/* oxlint-disable import/no-nodejs-modules -- Runs Babel in Node, like Metro does. */
import {execFileSync} from 'node:child_process'
import path from 'node:path'

import {type PluginItem, transformSync} from '@babel/core'

const root = path.resolve(__dirname, '../..')
const {hoistCompilerSentinels} = require(path.join(root, 'babel.config.js'))

function transform(
  code: string,
  plugins: PluginItem[] = [hoistCompilerSentinels],
) {
  return transformSync(code, {
    babelrc: false,
    configFile: false,
    // The Worklets plugin reads the file from disk.
    filename: __filename,
    plugins,
  })!.code!
}

function count(code: string, needle: string) {
  return code.split(needle).length - 1
}

const MEMO = 'Symbol.for("react.memo_cache_sentinel")'
const EARLY = 'Symbol.for("react.early_return_sentinel")'

describe('hoistCompilerSentinels', () => {
  it('hoists sentinels inside functions to one module-level const', () => {
    const out = transform(`
      'use strict'
      import {c as _c} from 'react/compiler-runtime'
      function A() {
        const $ = _c(2)
        let t0
        if ($[0] === ${MEMO}) { t0 = 1; $[0] = t0 } else { t0 = $[0] }
        if ($[1] === ${MEMO}) { $[1] = 2 }
        return t0
      }
      const B = () => {
        let t1 = ${EARLY}
        if ($[0] === ${MEMO}) {}
        if (t1 !== ${EARLY}) return t1
      }
    `)
    expect(out).toMatchInlineSnapshot(`
"'use strict';

const _memoCacheSentinel = Symbol.for("react.memo_cache_sentinel");
const _earlyReturnSentinel = Symbol.for("react.early_return_sentinel");
import { c as _c } from 'react/compiler-runtime';
function A() {
  const $ = _c(2);
  let t0;
  if ($[0] === _memoCacheSentinel) {
    t0 = 1;
    $[0] = t0;
  } else {
    t0 = $[0];
  }
  if ($[1] === _memoCacheSentinel) {
    $[1] = 2;
  }
  return t0;
}
const B = () => {
  let t1 = _earlyReturnSentinel;
  if ($[0] === _memoCacheSentinel) {}
  if (t1 !== _earlyReturnSentinel) return t1;
};"
`)
  })

  it('avoids name collisions', () => {
    const out = transform(`
      const _memoCacheSentinel = 1
      function A() { return ${MEMO} }
    `)
    expect(out).toContain(`const _memoCacheSentinel2 = ${MEMO}`)
    expect(out).toContain('return _memoCacheSentinel2')
    expect(out).toContain('const _memoCacheSentinel = 1')
  })

  it('leaves calls alone when Symbol is shadowed', () => {
    const code = `
      function A(Symbol) { return ${MEMO} }
      const Symbol2 = 1
      function B() { const Symbol = {for: () => 1}; return ${MEMO} }
    `
    expect(transform(code)).toBe(transform(code, []))
  })

  it('leaves other Symbol.for calls alone', () => {
    const code = `
      function A(key) {
        return [Symbol.for(key), Symbol.for('react.memo'), Symbol.for(), Symbol.for('react.memo_cache_sentinel', 1), Symbol['for']('react.memo_cache_sentinel'), 'Symbol'.for('react.memo_cache_sentinel')]
      }
    `
    expect(transform(code)).toBe(transform(code, []))
  })

  it('leaves serialized worklet code alone', () => {
    const code = `
      function w() {
        'worklet'
        const f = () => ${MEMO}
        return ${MEMO}
      }
      const v = () => {
        'worklet'
        return ${MEMO}
      }
    `
    expect(transform(code)).toBe(transform(code, []))

    /*
     * The Worklets plugin serializes worklets as it enters them, before this
     * plugin reaches their bodies. The serialized code (what the UI runtime
     * runs) and its closure must not change; the JS-thread copy may use the
     * module-level constant.
     */
    const worklets: PluginItem = [
      'react-native-worklets/plugin',
      {strictGlobal: true},
    ]
    const serialized = (out: string) =>
      out.match(/^\s*(code|__closure|\w+\.__closure)\b.*$/gm)
    const withHoist = transform(code, [hoistCompilerSentinels, worklets])
    const without = transform(code, [worklets])
    expect(serialized(without)).toHaveLength(2)
    expect(serialized(withHoist)).toEqual(serialized(without))
    expect(serialized(withHoist)!.join('\n')).toContain(
      MEMO.replace(/"/g, '\\"'),
    )
  })

  it('leaves module-level calls alone', () => {
    const code = `const s = ${MEMO}; if (x === ${MEMO}) {}`
    expect(transform(code)).toBe(transform(code, []))
  })

  it('does not change modules without sentinels', () => {
    const code = `import x from 'y'\nexport function A() { return Symbol.iterator }`
    expect(transform(code)).toBe(transform(code, []))
  })

  it('is idempotent', () => {
    const once = transform(`
      function A() { return [${MEMO}, ${MEMO}, ${EARLY}] }
    `)
    expect(transform(once)).toBe(once)
    expect(count(once, MEMO)).toBe(1)
    expect(count(once, EARLY)).toBe(1)
  })

  it('sees React Compiler output in the app babel config', () => {
    const source = `
      import {Text} from 'react-native'
      export function Greeting({name}: {name: string}) {
        const header = <Text>Hi</Text>
        return <>{header}<Text>{name}</Text></>
      }
      export function Footer() {
        return <Text>Bye</Text>
      }
    `
    /*
     * Run outside the Jest sandbox, which stubs the crypto module React
     * Compiler needs, the same way Metro runs Babel.
     */
    const out = execFileSync(
      process.execPath,
      [
        '-e',
        `process.stdout.write(require('@babel/core').transformSync(process.argv[1], {
          root: process.cwd(),
          filename: 'src/Greeting.tsx',
        }).code)`,
        source,
      ],
      {cwd: root, encoding: 'utf8'},
    )
    expect(out).toContain('react/compiler-runtime')
    expect(count(out, MEMO)).toBe(1)
    expect(out).toMatch(/_memoCacheSentinel\s*=\s*Symbol\.for/)
    expect(out).toMatch(/\$\[\d\]\s*===\s*_memoCacheSentinel/)
  })
})
