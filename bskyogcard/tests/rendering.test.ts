import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {test} from 'node:test'

import {type AppBskyGraphDefs} from '@atproto/api'
import {renderAsync} from '@resvg/resvg-js'
import {createElement} from 'react'
import satori from 'satori'

import {
  getStarterPackTitle,
  StarterPack,
  STARTERPACK_HEIGHT,
  STARTERPACK_WIDTH,
} from '../src/components/StarterPack.js'

const fonts = [
  {name: 'Inter', weight: 700 as const, file: 'Inter-Bold.ttf'},
  {name: 'Inter', weight: 400 as const, file: 'Inter-Regular.ttf'},
  {name: 'Inter', weight: 600 as const, file: 'Inter-SemiBold.ttf'},
].map(({file, ...font}) => ({
  ...font,
  data: readFileSync(new URL(`../src/assets/fonts/${file}`, import.meta.url)),
}))

function starterPack(name: string): AppBskyGraphDefs.StarterPackView {
  return {
    uri: 'at://did:plc:example/app.bsky.graph.starterpack/example',
    cid: 'example',
    creator: {did: 'did:plc:example', handle: 'example.bsky.social'},
    record: {
      $type: 'app.bsky.graph.starterpack',
      name,
      list: 'at://did:plc:example/app.bsky.graph.list/example',
      createdAt: '2026-12-07T00:00:00.000Z',
    },
    indexedAt: '2026-12-07T00:00:00.000Z',
  }
}

const titles = [
  "preacherdaryl.bsky.social's Starter Pack",
  "\u202apreacherdaryl.bsky.social\u202c's Starter Pack",
  "@\u202aalfredoh1234.bsky.socia…'s StarterPack (v.alpha)",
  '\u202a',
  '\u202c',
  '\u200e',
  '\u200f',
  '\u2066example.bsky.social\u2069',
]

for (const title of titles) {
  test(`renders a starter pack named ${JSON.stringify(title)}`, async () => {
    const pack = starterPack(title)
    assert.equal(getStarterPackTitle(pack), title)
    const svg = await satori(
      createElement(StarterPack, {starterPack: pack, images: new Map()}),
      {fonts, width: STARTERPACK_WIDTH, height: STARTERPACK_HEIGHT},
    )
    const output = await renderAsync(svg)
    assert.equal(output.width, STARTERPACK_WIDTH)
    assert.equal(output.height, STARTERPACK_HEIGHT)
    assert.ok(output.asPng().length > 0)
  })
}

/* Exercise every patched bundle, including repeated shaping in one process. */
const require = createRequire(import.meta.url)
for (const entry of ['satori', 'satori/standalone', 'satori/experimental']) {
  for (const format of ['import', 'require']) {
    test(`${entry} (${format}) handles repeated empty glyph runs`, async () => {
      const renderer: typeof import('satori') =
        format === 'import' ? await import(entry) : require(entry)
      if (entry === 'satori/standalone') {
        await renderer.init(readFileSync(require.resolve('satori/layout.wasm')))
      }
      for (let i = 0; i < 150; i++) {
        const svg = await renderer.default(
          createElement('div', {style: {fontFamily: 'Inter'}}, '\u202a'),
          {fonts, width: 100, height: 100},
        )
        assert.match(svg, /<svg/)
      }
      const svg = await renderer.default(
        createElement('div', {style: {fontFamily: 'Inter'}}, 'Still rendering'),
        {fonts, width: 100, height: 100},
      )
      assert.match(svg, /<path/)
    })
  }
}
