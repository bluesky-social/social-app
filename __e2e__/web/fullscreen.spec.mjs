import {fileURLToPath} from 'node:url'

import {expect, test} from '@playwright/test'

const time = '2025-01-01T00:00:00.000Z'
const author = {did: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa', handle: 'reader.test'}
const quotedAuthor = {
  did: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
  handle: 'filmmaker.test',
}
const cid = 'bafyreiaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const quotedUri = `at://${quotedAuthor.did}/app.bsky.feed.post/3lqaaaaaaaaaa`
const tidSuffix = index =>
  Array.from(
    String(index).padStart(3, '0'),
    digit => 'abcdefghij'[Number(digit)],
  ).join('')
const profilePath = `/profile/${author.did}`
const segment = filename =>
  fileURLToPath(new URL(`./fixtures/${filename}`, import.meta.url))

function createFeed(origin) {
  const quote = {
    $type: 'app.bsky.embed.record#view',
    record: {
      $type: 'app.bsky.embed.record#viewRecord',
      uri: quotedUri,
      cid,
      author: quotedAuthor,
      value: {
        $type: 'app.bsky.feed.post',
        text: 'A blue test video',
        createdAt: time,
      },
      embeds: [
        {
          $type: 'app.bsky.embed.video#view',
          cid,
          playlist: `${origin}/__fixture/fullscreen.m3u8`,
          aspectRatio: {width: 320, height: 180},
        },
      ],
      indexedAt: time,
    },
  }
  return {
    feed: Array.from({length: 31}, (_, i) => ({
      post: {
        uri: `at://${author.did}/app.bsky.feed.post/3lqaaaaaaa${tidSuffix(i)}`,
        cid,
        author,
        record: {
          $type: 'app.bsky.feed.post',
          createdAt: time,
          text:
            i === 20
              ? 'A quote containing a video'
              : `Fixture row ${i}\n\n${'This synthetic text keeps the video deep in a scrolling feed. '.repeat(3)}`,
        },
        embed: i === 20 ? quote : undefined,
        indexedAt: time,
      },
    })),
  }
}

test.beforeEach(async ({page, baseURL}) => {
  const origin = new URL(baseURL).origin
  await page.route('**/*', async route => {
    const url = new URL(route.request().url())
    if (url.pathname === '/__fixture/fullscreen.m3u8') {
      return route.fulfill({
        path: segment('fullscreen.m3u8'),
        contentType: 'application/vnd.apple.mpegurl',
      })
    }
    if (url.pathname === '/__fixture/fullscreen-0.mpegts') {
      return route.fulfill({
        path: segment('fullscreen-0.mpegts'),
        contentType: 'video/mp2t',
      })
    }
    // Keep the anonymous app and its flag evaluation independent of the network.
    const handlers = {
      _health: {version: 'test'},
      'app.bsky.labeler.getServices': {views: []},
      'app.bsky.unspecced.getConfig': {checkEmailConfirmed: false},
      'app.bsky.unspecced.getTrends': {trends: []},
      'app.bsky.actor.getProfile': author,
      'app.bsky.feed.getAuthorFeed': createFeed(origin),
      'app.bsky.feed.getActorFeeds': {feeds: []},
      'app.bsky.graph.getLists': {lists: []},
      'com.atproto.identity.resolveHandle': {did: author.did},
    }
    const method = url.pathname.split('/xrpc/')[1]
    if (method && Object.hasOwn(handlers, method)) {
      return route.fulfill({
        json: handlers[method],
        headers: {'access-control-allow-origin': '*'},
      })
    }
    if (url.pathname.includes('/gb/api/features/'))
      return route.fulfill({
        json: {features: {}},
        headers: {'access-control-allow-origin': '*'},
      })
    if (url.origin === origin) return route.continue()
    return route.abort()
  })
})

async function visitVideo(page) {
  await page.goto(profilePath, {
    waitUntil: 'domcontentloaded',
    timeout: 120_000,
  })
  const quote = page.getByRole('link', {
    name: 'Post by filmmaker.test',
    exact: true,
  })
  await expect(page.getByText(/Fixture row 0/).first()).toBeVisible({
    timeout: 45_000,
  })
  for (let i = 0; i < 22 && !(await quote.count()); i++) {
    await page.mouse.move(Math.floor(page.viewportSize().width / 2), 700)
    await page.mouse.wheel(0, 620)
    // Let the virtualized list process each scroll before looking for the row.
    await page.evaluate(
      () =>
        new Promise(resolve =>
          requestAnimationFrame(() => requestAnimationFrame(resolve)),
        ),
    )
  }
  await quote.evaluate(el => el.scrollIntoView({block: 'center'}))
  const player = quote.locator('video')
  await expect
    .poll(() => player.evaluate(video => video.readyState), {timeout: 45_000})
    .toBeGreaterThanOrEqual(2)
  const original = await player.elementHandle()
  const enter = quote.getByRole('button', {
    name: 'Enter fullscreen',
    exact: true,
  })
  return {enter, original}
}

async function checkFullscreenCycle(page, enter, original) {
  await enter.hover({timeout: 5_000})
  const scroll = await page.evaluate(() => scrollY)
  expect(scroll).toBeGreaterThan(1000)
  await enter.click({timeout: 5_000})
  await expect(
    page.getByRole('button', {name: 'Exit fullscreen', exact: true}),
  ).toBeVisible({timeout: 5_000})
  expect(
    await original.evaluate(
      video => video.isConnected && document.fullscreenElement?.contains(video),
    ),
  ).toBe(true)
  await page.evaluate(() => document.exitFullscreen())
  await expect
    .poll(async () => Math.abs((await page.evaluate(() => scrollY)) - scroll))
    .toBeLessThanOrEqual(1)
  await expect
    .poll(() => page.evaluate(() => document.fullscreenElement === null))
    .toBe(true)
  expect(await original.evaluate(video => video.isConnected)).toBe(true)
}

test('quoted player survives fullscreen and restores scroll on repeated exit', async ({
  page,
}) => {
  const {enter, original} = await visitVideo(page)
  await checkFullscreenCycle(page, enter, original)
  await checkFullscreenCycle(page, enter, original)
})

test('early near-screen observation does not remove a fullscreen video', async ({
  page,
  browserName,
}, testInfo) => {
  test.skip(
    browserName !== 'chromium',
    'Reproduces the Chromium entry scroll reset',
  )
  await page.addInitScript(() => {
    window.__earlyNearScreenDeliveries = 0
    const targets = new Map()
    const Observer = window.IntersectionObserver
    window.IntersectionObserver = class extends Observer {
      constructor(callback, options) {
        super(callback, options)
        if (options?.rootMargin === '50% 0px') {
          targets.set(this, {callback, elements: new Set()})
        }
      }
      observe(element) {
        targets.get(this)?.elements.add(element)
        super.observe(element)
      }
      unobserve(element) {
        targets.get(this)?.elements.delete(element)
        super.unobserve(element)
      }
      disconnect() {
        targets.delete(this)
        super.disconnect()
      }
    }
    const request = Element.prototype.requestFullscreen
    Element.prototype.requestFullscreen = function (...args) {
      const quote = this.closest('[aria-label="Post by filmmaker.test"]')
      return request.apply(this, args).then(() => {
        // Deliver the entry before the fullscreenchange notification. Use the
        // real browser geometry, not a simulated fullscreen or scroll reset.
        for (const [observer, {callback, elements}] of targets) {
          for (const target of elements) {
            if (!quote || !target.isConnected || !quote.contains(target))
              continue
            const box = target.getBoundingClientRect()
            if (
              box.top <= innerHeight * 1.5 &&
              box.bottom >= -innerHeight * 0.5
            )
              continue
            window.__earlyNearScreenDeliveries++
            callback(
              [{target, boundingClientRect: box, isIntersecting: false}],
              observer,
            )
          }
        }
      })
    }
  })
  const {enter, original} = await visitVideo(page)
  try {
    await checkFullscreenCycle(page, enter, original)
  } finally {
    const deliveries = await page.evaluate(
      () => window.__earlyNearScreenDeliveries,
    )
    await testInfo.attach('early near-screen callback deliveries', {
      body: String(deliveries),
      contentType: 'text/plain',
    })
  }
})

test('rejected fullscreen request does not block another attempt', async ({
  page,
  browserName,
}) => {
  test.skip(
    browserName !== 'chromium',
    'Exercises the shared request guard once',
  )
  await page.addInitScript(() => {
    const request = Element.prototype.requestFullscreen
    Element.prototype.requestFullscreen = function (...args) {
      Element.prototype.requestFullscreen = request
      window.__fullscreenRequestRejected = true
      return Promise.reject(
        new DOMException('Test rejection', 'NotAllowedError'),
      )
    }
  })
  const failures = []
  page.on('pageerror', error => failures.push(error))
  const {enter, original} = await visitVideo(page)
  await enter.hover()
  await enter.click()
  await expect
    .poll(() => page.evaluate(() => window.__fullscreenRequestRejected))
    .toBe(true)
  expect(failures).toEqual([])
  await checkFullscreenCycle(page, enter, original)
})

test.describe('narrow Firefox viewport', () => {
  test.use({viewport: {width: 760, height: 936}})
  test('restores the quote after exiting fullscreen', async ({
    page,
    browserName,
  }) => {
    test.skip(
      browserName !== 'firefox',
      'Smoke test for the narrow Firefox layout',
    )
    const {enter, original} = await visitVideo(page)
    await checkFullscreenCycle(page, enter, original)
  })
})
