import {View} from 'react-native'

import {atoms as a} from '#/alf'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {base, kawaii, welcome} from '#/components/atmosphere/PhotoCard/fixtures'
import {H2, Text} from '#/components/Typography'
import {type app} from '#/lexicons'

const view: app.bsky.embed.external.ViewGallery = {
  ...base,
  likeCount: 24,
  photoCount: 6,
  items: Array.from({length: 6}, (_, index) => ({
    $type: 'app.bsky.embed.external#viewGalleryImage',
    thumbnail: index % 2 ? kawaii : welcome,
    fullsize: index % 2 ? kawaii : welcome,
    alt: index % 2 ? 'A colorful pattern' : 'Clouds in a bright blue sky',
    aspectRatio: {width: 3, height: 4},
  })),
}

const busyView: app.bsky.embed.external.ViewGallery = {
  ...view,
  items: [view.items[1], ...view.items.slice(1)],
}

const examples: {
  title: string
  view: app.bsky.embed.external.ViewGallery
  blur?: boolean
}[] = [
  {title: 'D3 - blur and dark gradient', view},
  {title: 'D2 - gradient-only fallback', view, blur: false},
  {title: 'D3 - busy cover', view: busyView},
  {title: 'D2 - busy cover, no blur', view: busyView, blur: false},
  {
    title: 'Single photo, no preview stack',
    view: {...view, items: view.items.slice(0, 1), photoCount: 1},
  },
  {
    title: 'Two photos',
    view: {...view, items: view.items.slice(0, 2), photoCount: 2},
  },
  {
    title: 'Only some photos returned by the server',
    view: {...view, items: view.items.slice(0, 3), photoCount: 12},
  },
  {
    title: 'Title as caption, zero favorites',
    view: {...view, description: '', likeCount: 0},
  },
  {
    title: 'No caption or known app',
    view: {...view, title: '', description: '', providerId: undefined},
  },
  {
    title: 'Long author and caption',
    view: {
      ...view,
      description: view.description.repeat(4),
      associatedProfiles: [
        {
          ...base.associatedProfiles[0],
          displayName: 'Riley Rivers with a very long display name 🌻',
          handle: 'a-very-long-handle.example.com',
        },
      ],
    },
  },
]

/** Photo covers with no record refs, so favorites never write to an account. */
export function PhotoCardStorybook() {
  return (
    <View testID="photoCardStorybook" style={a.gap_lg}>
      <Text>
        Mocked views have no associatedRefs, so Favorite is read-only. The stack
        previews photos but does not scroll or change the cover.
      </Text>
      {examples.map(example => (
        <View key={example.title} style={a.gap_md}>
          <H2>{example.title}</H2>
          <PhotoCard view={example.view} blur={example.blur} />
          <PhotoCard
            variant="compact"
            view={example.view}
            blur={example.blur}
          />
        </View>
      ))}
    </View>
  )
}
