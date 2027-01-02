/* eslint-disable import/no-nodejs-modules -- Runs in Node. */
/*
 * Draws the theme picker's swatches as PNGs at 1x, 2x and 3x: a circle with
 * the theme's top-to-bottom card gradient. Native menus can't render React
 * views, so they show these images instead. Rerun after changing a theme's
 * gradient:
 *
 *   node scripts/generate-invite-theme-swatches.mts
 */
import {writeFileSync} from 'node:fs'
import {crc32, deflateSync} from 'node:zlib'

import {
  INVITE_THEME_KEYS,
  INVITE_THEMES,
} from '../src/features/inviteFriends/themes.ts'

const OUT_DIR = new URL(
  '../src/features/inviteFriends/swatches/',
  import.meta.url,
)
/** Points, or dp on Android. */
const SIZE = 20
const SUPERSAMPLE = 4

function hexToRgb(hex: string) {
  const n = parseInt(hex.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function chunk(type: string, data: Buffer) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const out = Buffer.alloc(body.length + 8)
  out.writeUInt32BE(data.length, 0)
  body.copy(out, 4)
  out.writeUInt32BE(crc32(body), body.length + 4)
  return out
}

function encodePng(width: number, height: number, rgba: Buffer) {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header.set([8, 6, 0, 0, 0], 8) // 8-bit RGBA, no interlace
  const rows = Buffer.alloc((width * 4 + 1) * height)
  for (let y = 0; y < height; y++) {
    // Each row starts with filter type 0 (none).
    rgba.copy(rows, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(rows, {level: 9})),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

function drawSwatch(px: number, from: string, to: string) {
  const [a, b] = [hexToRgb(from), hexToRgb(to)]
  const rgba = Buffer.alloc(px * px * 4)
  const r = px / 2
  for (let y = 0; y < px; y++) {
    const t = (y + 0.5) / px
    for (let x = 0; x < px; x++) {
      // Coverage of the pixel by the circle, for antialiased edges.
      let inside = 0
      for (let sy = 0; sy < SUPERSAMPLE; sy++) {
        for (let sx = 0; sx < SUPERSAMPLE; sx++) {
          const dx = x + (sx + 0.5) / SUPERSAMPLE - r
          const dy = y + (sy + 0.5) / SUPERSAMPLE - r
          if (dx * dx + dy * dy <= r * r) inside++
        }
      }
      const i = (y * px + x) * 4
      for (let c = 0; c < 3; c++) {
        rgba[i + c] = Math.round(a[c] + (b[c] - a[c]) * t)
      }
      rgba[i + 3] = Math.round((inside / SUPERSAMPLE ** 2) * 255)
    }
  }
  return encodePng(px, px, rgba)
}

for (const key of INVITE_THEME_KEYS) {
  const {gradientFrom, gradientTo} = INVITE_THEMES[key].light
  for (const scale of [1, 2, 3]) {
    const suffix = scale === 1 ? '' : `@${scale}x`
    writeFileSync(
      new URL(`${key}${suffix}.png`, OUT_DIR),
      drawSwatch(SIZE * scale, gradientFrom, gradientTo),
    )
  }
}
