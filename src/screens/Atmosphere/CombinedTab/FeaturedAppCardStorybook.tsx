import {View} from 'react-native'

import {
  kawaii,
  welcome,
} from '#/screens/Atmosphere/ActivityTab/components/GalleryCardStorybook'
import {type FeaturedApp} from '#/screens/Atmosphere/data/exploreData'
import {getAppMetric} from '#/screens/Atmosphere/metrics/apps'
import {atoms as a, useTheme} from '#/alf'
import {H2} from '#/components/Typography'
import {type app} from '#/lexicons'
import {AppCardSkeleton, FeaturedAppCard} from './FeaturedAppsInterstitial'

const CARD_WIDTH = 320

const profile = {
  did: 'did:plc:storybookappstorybookapp',
  handle: 'fieldnotes.example.com',
  displayName: 'Field Notes',
  avatar: kawaii,
  followersCount: 6662,
} satisfies app.bsky.actor.defs.ProfileViewDetailed

const followers = [
  {did: 'did:plc:follower1follower1foll', handle: 'sam.example.com'},
  {
    did: 'did:plc:follower2follower2foll',
    handle: 'jo.example.com',
    avatar: kawaii,
  },
] satisfies app.bsky.actor.defs.ProfileViewBasic[]

const base = {
  id: 'storybook',
  title: 'Field Notes',
  description:
    'The easiest way to write a blog, newsletter, or website on the open social web.',
  url: 'https://fieldnotes.example.com',
  category: 'writing',
  logo: kawaii,
  backgroundImage: welcome,
} satisfies FeaturedApp

const examples: [string, FeaturedApp][] = [
  [
    'Website and profile, followers you know',
    {
      ...base,
      profile: {
        ...profile,
        viewer: {knownFollowers: {count: 2, followers}},
      },
    },
  ],
  ['Website and profile, follower count only', {...base, profile}],
  ['Website only', base],
  [
    'Profile only, no logo',
    {...base, url: undefined, logo: undefined, profile},
  ],
  [
    'Long title and description',
    {
      ...base,
      title: 'A featured app with a remarkably long name',
      description:
        'A description long enough to run past the two lines the card has room for, so it truncates instead of pushing the buttons down.',
      profile,
    },
  ],
]

/** The Activity feed's featured app cards with mocked apps, for manual QA. */
export function FeaturedAppCardStorybook() {
  return (
    <View style={[a.gap_lg]}>
      {examples.map(([title, app], index) => (
        <View key={title} style={[a.gap_md]}>
          <H2>{title}</H2>
          <CardBackdrop>
            <FeaturedAppCard
              app={app}
              metric={getAppMetric({app, position: index})}
            />
          </CardBackdrop>
        </View>
      ))}
      <View style={[a.gap_md]}>
        <H2>Loading</H2>
        <CardBackdrop>
          <AppCardSkeleton />
        </CardBackdrop>
      </View>
    </View>
  )
}

/** The interstitial's background, so the card's edges show. */
function CardBackdrop({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <View style={[a.p_lg, a.rounded_lg, t.atoms.bg_contrast_25]}>
      <View style={{width: CARD_WIDTH}}>{children}</View>
    </View>
  )
}
