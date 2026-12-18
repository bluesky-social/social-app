import {View} from 'react-native'
import {Asset} from 'expo-asset'

import {atoms as a} from '#/alf'
import {Document} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'
import {H2} from '#/components/Typography'
import {type app, site} from '#/lexicons'

const IMAGE =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAGklEQVR42mOQ9bsBRLpX9gMRAwoHQkGEUDgAaFoYGUn9uwMAAAAASUVORK5CYII='

const author = {
  did: 'did:plc:abcdefghijklmnopqrstuvwx',
  handle: 'riley.example.com',
  displayName: 'Riley Rivers',
} satisfies app.bsky.actor.defs.ProfileViewBasic

const likers = [
  {
    did: 'did:plc:liker1liker1liker1liker1l',
    handle: 'danielle.example.com',
    displayName: 'danielle yuhan',
    avatar: IMAGE,
  },
  {
    did: 'did:plc:liker2liker2liker2liker2l',
    handle: 'sam.example.com',
    displayName: 'Sam Okafor',
    avatar: IMAGE,
  },
  {
    did: 'did:plc:liker3liker3liker3liker3l',
    handle: 'jo.example.com',
    avatar: IMAGE,
  },
] satisfies app.bsky.actor.defs.ProfileViewBasic[]

/** More known likers than the face pile shows: two faces, then "+3". */
const manyLikers = [
  ...likers,
  {
    did: 'did:plc:liker4liker4liker4liker4l',
    handle: 'mo.example.com',
    displayName: 'Mo Haddad',
    avatar: IMAGE,
  },
  {
    did: 'did:plc:liker5liker5liker5liker5l',
    handle: 'ari.example.com',
    avatar: IMAGE,
  },
] satisfies app.bsky.actor.defs.ProfileViewBasic[]

/** Enough known likers for a wide "+55". */
const lotsOfLikers = Array.from(
  {length: 57},
  (_, i) =>
    ({
      did: `did:plc:lots${String(i).padStart(22, '0')}`,
      handle: `liker${i}.example.com`,
      avatar: IMAGE,
    }) satisfies app.bsky.actor.defs.ProfileViewBasic,
)

export const publication = {
  uri: 'https://example.com/field-notes',
  title: 'Field Notes',
  description: 'Small observations about nature, design, and everyday life.',
  logo: IMAGE,
  associatedRefs: [
    {
      uri: `at://${author.did}/${site.standard.publication.$type}/storybook`,
      cid: 'bafyreicl6ujc6ncfktctxxroxognfn7d2fqavvrryoc2lv6m4i6hpbkfti',
    },
  ],
  associatedProfiles: [author],
} satisfies app.bsky.embed.external.ViewArticlePublication

export const document = {
  uri: 'https://example.com/field-notes/looking-closely',
  title: 'The art of looking closely: a whole world hiding in plain sight',
  description:
    'A walk around the neighborhood reveals a whole world hiding in plain sight.',
  image: Asset.fromModule(
    require('../../../../assets/images/welcome-modal-bg.jpg'),
  ).uri as `${string}:${string}`,
  createdAt: '2026-01-15T12:00:00.000Z',
  readingTime: 5,
  viewer: {knownLikers: likers, knownLikerCount: 5},
  likeCount: 27,
  publisher: publication,
  associatedRefs: [
    {
      uri: `at://${author.did}/${site.standard.document.$type}/storybook`,
      cid: 'bafyreig3yg2msah74sgvow25uxddqbabex3f3mh6hysess3w5kmgiv6zqy',
    },
    ...publication.associatedRefs,
  ],
  associatedProfiles: [author],
} satisfies app.bsky.embed.external.ViewArticle

const singleKnownLikerDocument = {
  ...document,
  likeCount: 12,
  viewer: {knownLikers: likers.slice(0, 1), knownLikerCount: 1},
} satisfies app.bsky.embed.external.ViewArticle

const manyKnownLikersDocument = {
  ...document,
  likeCount: 42,
  viewer: {knownLikers: manyLikers, knownLikerCount: manyLikers.length},
} satisfies app.bsky.embed.external.ViewArticle

const lotsOfKnownLikersDocument = {
  ...document,
  likeCount: 1234,
  viewer: {knownLikers: lotsOfLikers, knownLikerCount: lotsOfLikers.length},
} satisfies app.bsky.embed.external.ViewArticle

/* Recommended, but by nobody the viewer follows. */
const noKnownLikersDocument = {
  ...document,
  viewer: {},
} satisfies app.bsky.embed.external.ViewArticle

const noLikersDocument = {
  ...document,
  likeCount: 0,
  viewer: {},
} satisfies app.bsky.embed.external.ViewArticle

const noImageDocument = {
  ...document,
  image: undefined,
} satisfies app.bsky.embed.external.ViewArticle

const noPublicationDocument = {
  ...noLikersDocument,
  image: undefined,
  publisher: undefined,
} satisfies app.bsky.embed.external.ViewArticle

const leafletPublication = {
  ...publication,
  uri: 'https://fieldnotes.leaflet.pub',
  providerId: 'leaflet.pub',
  theme: {accent: '#4a7318', accentForeground: '#ffffff'},
} satisfies app.bsky.embed.external.ViewArticlePublication

const leafletDocument = {
  ...document,
  uri: 'https://fieldnotes.leaflet.pub/looking-closely',
  providerId: 'leaflet.pub',
  publisher: leafletPublication,
} satisfies app.bsky.embed.external.ViewArticle

const subscribedLeafletPublication = {
  ...leafletPublication,
  description: 'A weekly round up of what’s happening in the atmosphere.',
  subscriptionCount: 31,
  subscribers: likers,
  viewer: {
    knownSubscribers: likers.slice(0, 2),
    knownSubscriberCount: 2,
  },
} satisfies app.bsky.embed.external.ViewArticlePublication

const subscribedDocument = {
  ...document,
  publisher: {
    ...publication,
    viewer: {
      subscription: `at://${author.did}/${site.standard.graph.subscription.$type}/storybook`,
    },
  },
} satisfies app.bsky.embed.external.ViewArticle

const themedSubscribedDocument = {
  ...leafletDocument,
  publisher: {
    ...leafletPublication,
    viewer: subscribedDocument.publisher.viewer,
  },
} satisfies app.bsky.embed.external.ViewArticle

const notSubscribedDocument = {
  ...document,
  publisher: {...publication, viewer: {}},
} satisfies app.bsky.embed.external.ViewArticle

/** Article cards with mocked views, for manual QA. */
export function DocumentStorybook() {
  return (
    <View testID="documentStorybook" style={[a.gap_lg]}>
      <View style={[a.gap_md]}>
        <H2>Document, image and publication bar</H2>
        <Document view={document} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, generated header, no recommendations</H2>
        <Document
          view={{
            ...noLikersDocument,
            image: undefined,
            publisher: leafletPublication,
          }}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, generated header, no description</H2>
        <Document
          view={{
            ...leafletDocument,
            image: undefined,
            description: '',
            likeCount: 3,
          }}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, Leaflet publication</H2>
        <Document view={leafletDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, subscribed</H2>
        <Document view={themedSubscribedDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, no image, subscribed</H2>
        <Document view={{...themedSubscribedDocument, image: undefined}} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, long publication name and subscribed pill</H2>
        <Document
          view={{
            ...subscribedDocument,
            publisher: {
              ...subscribedDocument.publisher,
              title: 'Field Notes on Nature, Design, and Everyday Life',
            },
          }}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, not subscribed</H2>
        <Document view={notSubscribedDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, no image</H2>
        <Document view={noImageDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, no publication or recommenders</H2>
        <Document view={noPublicationDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, one known recommender</H2>
        <Document view={singleKnownLikerDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, more known recommenders than faces (+3)</H2>
        <Document view={manyKnownLikersDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, lots of known recommenders (+55)</H2>
        <Document view={lotsOfKnownLikersDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, Activity tab related activity first</H2>
        <Document
          view={document}
          recommenders={{actors: likers.slice(1, 2), actorCount: 1}}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, Activity tab related activity only</H2>
        <Document
          view={noKnownLikersDocument}
          recommenders={{actors: likers, actorCount: likers.length}}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document, unreadable publication colors fall back to neutral</H2>
        <Document
          view={{
            ...noImageDocument,
            publisher: {
              ...publication,
              theme: {accent: '#eeeeee', accentForeground: '#ffffff'},
            },
          }}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document compact</H2>
        <Document variant="compact" view={document} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document compact, publication colors and subscribed pill</H2>
        <Document variant="compact" view={themedSubscribedDocument} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Document compact, no recommendations</H2>
        <Document
          variant="compact"
          view={{...noLikersDocument, readingTime: undefined}}
        />
      </View>
    </View>
  )
}

/** Publication cards with mocked views, for manual QA. */
export function PublicationStorybook() {
  return (
    <View testID="publicationStorybook" style={[a.gap_lg]}>
      <View style={[a.gap_md]}>
        <H2>Publication, Leaflet, known subscribers</H2>
        <PublicationCard view={subscribedLeafletPublication} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication, themed</H2>
        <PublicationCard
          themed
          view={{
            ...subscribedLeafletPublication,
            theme: {
              background: '#0b0b0b',
              foreground: '#ffffff',
              accent: '#c2410c',
              accentForeground: '#ffffff',
            },
          }}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication, subscribed</H2>
        <PublicationCard
          view={{
            ...subscribedLeafletPublication,
            viewer: {
              ...subscribedLeafletPublication.viewer,
              subscription: `at://${author.did}/${site.standard.graph.subscription.$type}/storybook`,
            },
          }}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication, subscribers but none known</H2>
        <PublicationCard view={{...subscribedLeafletPublication, viewer: {}}} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication, no subscribers or app</H2>
        <PublicationCard view={{...publication, viewer: {}}} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication, unknown viewer state (no Subscribe)</H2>
        <PublicationCard view={publication} />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication compact</H2>
        <PublicationCard
          variant="compact"
          view={subscribedLeafletPublication}
        />
        <PublicationCard
          variant="compact"
          view={{...subscribedLeafletPublication, viewer: {}}}
        />
      </View>

      <View style={[a.gap_md]}>
        <H2>Publication compact, mobile layout (Subscribe in menu)</H2>
        <PublicationCard
          variant="compact"
          forceMobileLayout
          view={{...subscribedLeafletPublication, viewer: {}}}
        />
      </View>
    </View>
  )
}
