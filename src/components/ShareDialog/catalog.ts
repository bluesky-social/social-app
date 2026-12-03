/*
 * The apps the post share sheet can send a post to. This file is the single
 * source of truth: app.config.js loads it at build time to declare the iOS
 * schemes and Android packages we're allowed to detect, so it must not import
 * anything and must only use TypeScript that Node can strip (no enums or
 * namespaces). Adding a scheme or package needs a native build; other edits
 * ship over the air.
 */

export type ShareContent = {
  /** The public bsky.app link to the post. */
  url: string
  /** Subject line, for apps that take one (email, Reddit). */
  title: string
}

type GetShareUrl = (content: ShareContent) => string

/**
 * For apps that can't be detected, like Germ, which has no URL scheme on iOS.
 * Always shown: the share link must be a universal link (iOS) or verified app
 * link (Android), which opens only if the app takes it. Otherwise the app's
 * store page opens, so the person can get it, or the share link opens in the
 * browser if there's no store app (e.g. the iOS Simulator).
 */
export type AppLinkSharePlatform = {
  scheme?: never
  packages?: never
  getShareUrl: GetShareUrl
  /**
   * Must open the store app directly (`itms-apps:` on iOS, `market:` on
   * Android), so it fails rather than opening a browser page when there's no
   * store app.
   */
  storeUrl: string
  copyAndOpen?: never
  pasteFallback?: never
  directShare?: never
}

export type IOSSharePlatform =
  | ({
      /**
       * Checked with `canOpenURL` and declared in `LSApplicationQueriesSchemes`,
       * which allows at most 50. Also opens the app for `copyAndOpen`.
       */
      scheme: string
    } & (
      | {
          getShareUrl: GetShareUrl
          copyAndOpen?: never
          /**
           * If the share link won't open, fall back to `copyAndOpen`. For apps
           * whose share link is undocumented and might stop working.
           */
          pasteFallback?: true
        }
      | {
          getShareUrl?: never
          pasteFallback?: never
          /**
           * Copy the link and open the app, so the person pastes it. For apps with
           * no link that opens them with text filled in, since iOS can't send to
           * one app's share screen directly.
           */
          copyAndOpen: true
        }
    ))
  | AppLinkSharePlatform

export type AndroidSharePlatform =
  | {
      /** Any one installed counts. Declared in the manifest's `<queries>`. */
      packages: string[]
      scheme?: never
      getShareUrl: GetShareUrl
      directShare?: never
    }
  | {
      packages?: never
      /**
       * For system handlers with no fixed package, like `sms` and `mailto`.
       * Checked with `canOpenURL`.
       */
      scheme: string
      getShareUrl: GetShareUrl
      directShare?: never
    }
  | {
      packages: string[]
      scheme?: never
      getShareUrl?: never
      /**
       * Send the link to the app's own share screen. For apps with no link
       * that opens them with text filled in.
       */
      directShare: true
    }
  | AppLinkSharePlatform

export type SharePlatform = {
  /** Stable key, used in analytics and remote config. */
  id: string
  /** Brand name, not translated. */
  label: string
  /** Omitted when the app isn't supported on that OS. */
  ios?: IOSSharePlatform
  android?: AndroidSharePlatform
}

const enc = encodeURIComponent

const germShareUrl: GetShareUrl = ({url}) =>
  `https://germdm.app/s/#url=${enc(url)}`

/**
 * In default display order, by where people share posts today.
 */
const CATALOG = [
  {
    id: 'messages',
    label: 'Messages',
    ios: {
      scheme: 'sms',
      getShareUrl: ({url}) => `sms:&body=${enc(url)}`,
    },
    android: {
      scheme: 'sms',
      getShareUrl: ({url}) => `sms:?body=${enc(url)}`,
    },
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    ios: {
      scheme: 'whatsapp',
      getShareUrl: ({url}) => `whatsapp://send?text=${enc(url)}`,
    },
    android: {
      packages: ['com.whatsapp', 'com.whatsapp.w4b'],
      directShare: true,
    },
  },
  {
    id: 'discord',
    label: 'Discord',
    // No link fills in a message on iOS
    ios: {
      scheme: 'discord',
      copyAndOpen: true,
    },
    android: {
      packages: ['com.discord'],
      directShare: true,
    },
  },
  {
    id: 'telegram',
    label: 'Telegram',
    ios: {
      scheme: 'tg',
      getShareUrl: ({url}) => `https://t.me/share/url?url=${enc(url)}`,
    },
    android: {
      // Direct share, since the t.me link may not open Telegram X
      packages: ['org.telegram.messenger', 'org.thunderdog.challegram'],
      directShare: true,
    },
  },
  {
    id: 'signal',
    label: 'Signal',
    // No link fills in a message on iOS
    ios: {
      scheme: 'sgnl',
      copyAndOpen: true,
    },
    android: {
      packages: ['org.thoughtcrime.securesms'],
      directShare: true,
    },
  },
  {
    id: 'germ',
    label: 'Germ DM',
    ios: {
      getShareUrl: germShareUrl,
      storeUrl: 'itms-apps://apps.apple.com/app/id6446882771',
    },
    android: {
      getShareUrl: germShareUrl,
      storeUrl: 'market://details?id=com.germnetwork.germdm',
    },
  },
  {
    id: 'email',
    label: 'Email',
    ios: {
      scheme: 'mailto',
      getShareUrl: ({url, title}) =>
        `mailto:?subject=${enc(title)}&body=${enc(url)}`,
    },
    android: {
      scheme: 'mailto',
      getShareUrl: ({url, title}) =>
        `mailto:?subject=${enc(title)}&body=${enc(url)}`,
    },
  },
  {
    id: 'gmail',
    label: 'Gmail',
    ios: {
      scheme: 'googlegmail',
      getShareUrl: ({url, title}) =>
        `googlegmail:///co?subject=${enc(title)}&body=${enc(url)}`,
    },
    android: {
      packages: ['com.google.android.gm'],
      directShare: true,
    },
  },
  {
    id: 'facebook',
    label: 'Facebook',
    // The sharer.php link is reported to open the feed and drop the link
    ios: {
      scheme: 'fb',
      copyAndOpen: true,
    },
    android: {
      packages: ['com.facebook.katana'],
      directShare: true,
    },
  },
  {
    id: 'messenger',
    label: 'Messenger',
    ios: {
      scheme: 'fb-messenger',
      // Undocumented by Meta, but it's what other apps' share sheets use
      getShareUrl: ({url}) => `fb-messenger://share/?link=${enc(url)}`,
      pasteFallback: true,
    },
    android: {
      packages: ['com.facebook.orca'],
      directShare: true,
    },
  },
  {
    id: 'line',
    label: 'LINE',
    ios: {
      scheme: 'line',
      getShareUrl: ({url}) => `https://line.me/R/share?text=${enc(url)}`,
    },
    android: {
      packages: ['jp.naver.line.android'],
      getShareUrl: ({url}) => `https://line.me/R/share?text=${enc(url)}`,
    },
  },
  {
    id: 'snapchat',
    label: 'Snapchat',
    ios: {
      scheme: 'snapchat',
      getShareUrl: ({url}) =>
        `https://snapchat.com/scan?attachmentUrl=${enc(url)}`,
    },
    android: {
      packages: ['com.snapchat.android'],
      getShareUrl: ({url}) =>
        `https://snapchat.com/scan?attachmentUrl=${enc(url)}`,
    },
  },
  {
    id: 'reddit',
    label: 'Reddit',
    ios: {
      scheme: 'reddit',
      getShareUrl: ({url, title}) =>
        `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(title)}`,
    },
    android: {
      packages: ['com.reddit.frontpage'],
      getShareUrl: ({url, title}) =>
        `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(title)}`,
    },
  },
  {
    id: 'x',
    label: 'X',
    ios: {
      // Undocumented scheme; the x.com intent link is reported to open a login page
      scheme: 'twitter',
      getShareUrl: ({url}) => `twitter://post?message=${enc(url)}`,
    },
    android: {
      // twitter://post opens a blank composer on Android
      packages: ['com.twitter.android'],
      getShareUrl: ({url}) => `https://x.com/intent/post?text=${enc(url)}`,
    },
  },
  {
    id: 'threads',
    label: 'Threads',
    ios: {
      scheme: 'barcelona',
      getShareUrl: ({url}) =>
        `https://www.threads.com/intent/post?text=${enc(url)}`,
    },
    android: {
      packages: ['com.instagram.barcelona'],
      getShareUrl: ({url}) =>
        `https://www.threads.com/intent/post?text=${enc(url)}`,
    },
  },
] as const satisfies readonly SharePlatform[]

export type SharePlatformId = (typeof CATALOG)[number]['id']

/**
 * Every share platform, in default display order.
 */
export const SHARE_PLATFORMS: readonly (SharePlatform & {
  id: SharePlatformId
})[] = CATALOG

export function getSharePlatform(id: SharePlatformId): SharePlatform {
  const platform = SHARE_PLATFORMS.find(p => p.id === id)
  if (!platform) throw new Error(`Unknown share platform: ${id}`)
  return platform
}

/**
 * What the native builds must declare so the app can detect these apps. Used
 * by app.config.js.
 */
export function getNativeQueries(): {
  iosSchemes: string[]
  androidPackages: string[]
  androidSchemes: string[]
} {
  return {
    iosSchemes: unique(
      SHARE_PLATFORMS.flatMap(p => (p.ios?.scheme ? [p.ios.scheme] : [])),
    ),
    androidPackages: unique(
      SHARE_PLATFORMS.flatMap(p => p.android?.packages ?? []),
    ),
    androidSchemes: unique(
      SHARE_PLATFORMS.flatMap(p =>
        p.android?.scheme ? [p.android.scheme] : [],
      ),
    ),
  }
}

function unique(values: string[]): string[] {
  return [...new Set(values)]
}
