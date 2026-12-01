import {useState} from 'react'
import {ScrollView, View} from 'react-native'

import {
  asUri,
  kawaii,
  welcome,
} from '#/screens/Atmosphere/ActivityTab/components/GalleryCardStorybook'
import {AppCard} from '#/screens/Atmosphere/components/AppCard'
import {AppCardCompact} from '#/screens/Atmosphere/components/AppCard/AppCardCompact'
import {AppDialog} from '#/screens/Atmosphere/components/AppCard/AppDialog'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {H2, Text} from '#/components/Typography'
import {type app} from '#/lexicons'

const CARD_WIDTH = 320

function logo(letter: string, background: string, color = '#fff') {
  return asUri(
    `data:image/svg+xml,${encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="${background}"/><text x="32" y="43" text-anchor="middle" font-family="Arial,sans-serif" font-size="36" font-weight="700" fill="${color}">${letter}</text></svg>`,
    )}`,
  )
}

const followers = [
  {
    did: 'did:plc:follower1follower1foll',
    handle: 'sam.example.com',
    avatar: welcome,
  },
  {
    did: 'did:plc:follower2follower2foll',
    handle: 'jo.example.com',
    avatar: kawaii,
  },
  {
    did: 'did:plc:follower3follower3foll',
    handle: 'lee.example.com',
    avatar: welcome,
  },
] satisfies app.bsky.actor.defs.ProfileViewBasic[]

const profile = {
  did: 'did:plc:storybookappstorybookapp',
  handle: 'leaflet.pub',
  displayName: 'Leaflet',
  followersCount: 6662,
  viewer: {knownFollowers: {count: 3, followers}},
} satisfies app.bsky.actor.defs.ProfileViewDetailed

const leaflet = {
  id: 'storybook-leaflet',
  title: 'Leaflet',
  description:
    'The easiest way to make a blog, newsletter, or website on the open social web.',
  url: 'https://leaflet.pub',
  category: 'writing',
  logo: logo('L', '#c65300'),
  banner: welcome,
  profile,
} satisfies app.bsky.unspecced.getAtmosphereApps.AppCard

const sill = {
  ...leaflet,
  id: 'storybook-sill',
  title: 'Sill',
  description:
    'Top news shared by the people you trust. A link aggregation app for Bluesky.',
  url: 'https://sill.social',
  category: 'utils',
  logo: logo('S', '#ffffff', '#eb5100'),
  banner: undefined,
  profile: {...profile, handle: 'sill.social', followersCount: 1279},
} satisfies app.bsky.unspecced.getAtmosphereApps.AppCard

const attie = {
  ...leaflet,
  id: 'storybook-attie',
  title: 'Attie',
  description:
    'Make your own corner of the open social web. Sites, feeds, and reports, built by describing what you want.',
  url: 'https://attie.ai',
  category: 'utils',
  logo: logo('a', '#6245f5'),
  banner: undefined,
  profile: {...profile, handle: 'attie.ai', followersCount: 4980},
} satisfies app.bsky.unspecced.getAtmosphereApps.AppCard

const edgeCases: [string, app.bsky.unspecced.getAtmosphereApps.AppCard][] = [
  ['Website only', {...leaflet, profile: undefined}],
  [
    'Profile only, no logo or banner',
    {...leaflet, url: undefined, logo: undefined, banner: undefined},
  ],
  [
    'Follower count only',
    {...leaflet, profile: {...profile, viewer: undefined}},
  ],
  [
    'No category or description',
    {...leaflet, category: undefined, description: undefined},
  ],
  [
    'Long title and description',
    {
      ...leaflet,
      title: 'A featured app with a remarkably long name',
      description:
        'A description long enough to run past the two lines the cards have room for, so it truncates instead of pushing the followers and buttons out of the card.',
    },
  ],
  [
    'Failed banner',
    {...leaflet, banner: asUri('data:image/png;base64,invalid')},
  ],
]

const listingApps = [
  {
    ...leaflet,
    id: 'storybook-popfeed',
    title: 'Popfeed',
    url: 'https://popfeed.social',
    category: 'social',
    logo: logo('P', '#7053ff'),
    description: 'The home of pop culture in the Atmosphere.',
    profile: {...profile, viewer: {knownFollowers: {count: 55, followers}}},
  },
  {
    ...leaflet,
    id: 'storybook-anisota',
    title: 'Anisota',
    url: 'https://anisota.net',
    category: 'social',
    logo: logo('A', '#000000'),
    description:
      'A peaceful social media interface that helps you be offline more and online better.',
    profile: {...profile, viewer: {knownFollowers: {count: 100, followers}}},
  },
  {
    ...leaflet,
    id: 'storybook-plyr',
    title: 'plyr.fm',
    url: 'https://plyr.fm',
    category: 'audio',
    logo: logo('◎', '#0a1930', '#418cff'),
    description: 'Audio streaming app.',
    profile: {...profile, viewer: {knownFollowers: {count: 57, followers}}},
  },
  {
    ...attie,
    profile: {...profile, viewer: {knownFollowers: {count: 110, followers}}},
  },
  {
    ...leaflet,
    id: 'storybook-blacksky',
    title: 'Blacksky',
    url: 'https://blacksky.app',
    category: 'feeds',
    logo: logo('✶', '#ffffff', '#111111'),
    description:
      'Blacksky Algorithms | virtual 3rd places run by users [ blacksky.community ]',
    profile: {...profile, viewer: {knownFollowers: {count: 67, followers}}},
  },
  {
    ...leaflet,
    id: 'storybook-offprint',
    title: 'Offprint',
    url: 'https://offprint.app',
    logo: logo('ø', '#000000'),
    description:
      'Publishing infrastructure for the open web. Easily build your audience, monetize your work, and share your ideas.',
    profile: {...profile, viewer: {knownFollowers: {count: 78, followers}}},
  },
  {
    ...leaflet,
    id: 'storybook-indigo',
    title: 'Indigo',
    url: 'https://anilineapps.com',
    category: 'social',
    logo: logo('I', '#7065ff'),
    description:
      'Indigo is a beautiful third-party client for Bluesky and Mastodon that brings the two social networks together.',
    profile: undefined,
  },
  {
    ...leaflet,
    id: 'storybook-skyfeed',
    title: 'SkyFeed',
    url: 'https://skyfeed.eu',
    category: 'feeds',
    logo: logo('S', '#12283e', '#80c9ff'),
    description:
      'Open feed hosting for Bluesky, serving 90,000+ community feeds.',
    profile: {...profile, viewer: {knownFollowers: {count: 30, followers}}},
  },
] satisfies app.bsky.unspecced.getAtmosphereApps.AppCard[]

/** The Apps tab's full-width cards, including one without known followers. */
export function AppListingStorybook() {
  return (
    <View style={a.gap_md}>
      {listingApps.map((app, index) => (
        <AppCardCompact
          key={app.id}
          app={app}
          metric={getAppMetric({app, position: index})}
        />
      ))}
    </View>
  )
}

/** Default and compact app cards, plus the real detail dialog. */
export function AppCardStorybook() {
  const control = Dialog.useDialogControl()
  const [showImages, setShowImages] = useState(true)
  const apps = [leaflet, sill]

  return (
    <View style={[a.gap_2xl]}>
      <View style={[a.align_start, a.gap_md]}>
        <Text>
          Compact cards open the app sheet. Large cards have independent links.
        </Text>
        <Button
          label={showImages ? 'Show banner placeholders' : 'Load banner images'}
          color="secondary"
          size="small"
          onPress={() => setShowImages(!showImages)}>
          <ButtonText>
            {showImages ? 'Show banner placeholders' : 'Load banner images'}
          </ButtonText>
        </Button>
      </View>
      <View style={a.gap_md}>
        <H2>Default</H2>
        <CardBackdrop>
          {apps.map((app, index) => (
            <View key={app.id} style={{width: CARD_WIDTH}}>
              <AppCard
                app={{...app, banner: showImages ? app.banner : undefined}}
                metric={getAppMetric({app, position: index})}
              />
            </View>
          ))}
        </CardBackdrop>
      </View>
      <View style={a.gap_md}>
        <H2>Compact</H2>
        <CardBackdrop>
          {apps.map((app, index) => (
            <View key={app.id} style={{width: CARD_WIDTH}}>
              <AppCardCompact
                app={app}
                metric={getAppMetric({app, position: index})}
              />
            </View>
          ))}
        </CardBackdrop>
      </View>
      <View style={[a.align_start, a.gap_md]}>
        <H2>App sheet</H2>
        <Button
          label="Open Attie app sheet"
          color="secondary"
          size="small"
          onPress={() => control.open()}>
          <ButtonText>Open Attie app sheet</ButtonText>
        </Button>
        <AppDialog
          control={control}
          app={attie}
          metric={getAppMetric({app: attie, position: 0})}
        />
      </View>
      {edgeCases.map(([title, app], index) => (
        <View key={title} style={a.gap_md}>
          <H2>{title}</H2>
          <CardBackdrop>
            <View style={{width: CARD_WIDTH}}>
              <AppCard
                app={app}
                metric={getAppMetric({app, position: index})}
              />
            </View>
            <View style={{width: CARD_WIDTH}}>
              <AppCardCompact
                app={app}
                metric={getAppMetric({app, position: index})}
              />
            </View>
          </CardBackdrop>
        </View>
      ))}
    </View>
  )
}

function CardBackdrop({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <ScrollView
      horizontal
      style={[a.rounded_lg, t.atoms.bg_contrast_25]}
      contentContainerStyle={[a.p_lg, a.gap_md, a.align_start]}>
      {children}
    </ScrollView>
  )
}
