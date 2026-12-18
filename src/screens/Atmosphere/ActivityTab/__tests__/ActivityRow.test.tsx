import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {
  actorGroup,
  article,
  caelin,
  danielle,
  debbie,
  eric,
  gallery,
  item,
  label,
  manton,
  moderationOpts,
  NSID,
  page,
  paul,
  publication,
  related,
  subjectGroup,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {ActivityRow} from '#/screens/Atmosphere/ActivityTab/components/ActivityRow'
import {makeActivityListLink} from '#/screens/Atmosphere/ActivityTab/data/links'
import {
  type ActivityRow as ActivityRowModel,
  type TimelineEntry,
  toActivityRows,
} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {
  type AtmosphereFeedback,
  AtmosphereFeedbackProvider,
} from '#/components/atmosphere/feedFeedback'
import {AtmosphereMetricsScope} from '#/components/atmosphere/metrics/context'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {type app} from '#/lexicons'

const mockMetric = jest.fn()
const mockDocumentCard = jest.fn()

jest.mock('#/features/feedFeedback', () => ({useFeedFeedbackCore: jest.fn()}))
jest.mock('#/state/session', () => ({
  useSession: () => ({hasSession: false}),
}))
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy(
    {font_semi_bold: {fontWeight: '600'}, text_sm: {fontSize: 14}},
    {get: (target, key) => target[key as keyof typeof target] ?? {}},
  ),
  useAlf: () => ({fonts: {scaleMultiplier: 1}}),
  useTheme: () => ({
    atoms: new Proxy(
      {text: {color: '#111'}, text_contrast_medium: {color: '#666'}},
      {get: (target, key) => target[key as keyof typeof target] ?? {}},
    ),
    palette: {primary_500: '#0085ff'},
  }),
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Link', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  const MockLink = jest.fn(
    ({
      children,
      to,
      label,
      testID,
      onPress,
      style,
    }: {
      children: React.ReactNode
      to: string
      label: string
      testID?: string
      onPress?: () => void
      style?: React.ComponentProps<typeof Text>['style']
    }) => {
      return (
        <Text
          testID={testID}
          accessibilityRole="link"
          accessibilityLabel={label}
          accessibilityHint=""
          accessibilityValue={{text: to}}
          style={style}
          onPress={onPress}>
          {children}
        </Text>
      )
    },
  )
  return {InlineLinkText: MockLink, Link: MockLink}
})
jest.mock('#/components/Admonition', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Admonition: ({children}: {children: React.ReactNode}) => (
      <Text>{children}</Text>
    ),
  }
})
jest.mock('#/view/com/util/TimeElapsed', () => ({
  TimeElapsed: ({
    children,
  }: {
    children: (props: {timeElapsed: string}) => React.ReactNode
  }) => children({timeElapsed: '1h'}),
}))
jest.mock('#/view/com/util/UserAvatar', () => ({
  PreviewableUserAvatar: () => null,
}))
jest.mock('#/components/AvatarStack', () => ({AvatarStack: () => null}))
jest.mock('#/components/Button', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Button: ({
      label,
      testID,
      onPress,
    }: {
      label: string
      testID?: string
      onPress: () => void
    }) => (
      <Pressable
        testID={testID}
        accessibilityLabel={label}
        accessibilityHint=""
        onPress={onPress}
      />
    ),
  }
})
jest.mock('#/components/moderation/ModerationDetailsDialog', () => ({
  ModerationDetailsDialog: () => null,
  useModerationDetailsDialogControl: () => ({open: jest.fn()}),
}))
jest.mock('#/lib/moderation/useModerationCauseDescription', () => ({
  useModerationCauseDescription: () => ({name: 'Content warning'}),
}))
jest.mock('#/components/icons/community/Grain', () => ({GrainMark: () => null}))
jest.mock('#/components/icons/Arrow', () => ({
  ArrowRight_Stroke2_Corner0_Rounded: jest.fn(() => null),
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/components/atmosphere/standardSite/Document', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Document: (props: {
      onPressCallback: () => void
      onShareCallback?: () => void
    }) => {
      mockDocumentCard(props)
      const {onPressCallback, onShareCallback} = props
      return (
        <Pressable
          testID="documentCard"
          accessibilityLabel="Article"
          accessibilityHint=""
          onPress={onPressCallback}
          onLongPress={onShareCallback}
        />
      )
    },
  }
})
jest.mock('#/components/atmosphere/standardSite/PublicationCard', () => ({
  PublicationCard: () => null,
}))
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
jest.mock('#/components/atmosphere/PhotoCard', () => ({
  PhotoCard: jest.fn(() => null),
}))
jest.mock(
  '#/screens/Atmosphere/ActivityTab/components/ActivityGroupList',
  () => ({
    ActivityGroupList: () => null,
  }),
)

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderRow(row: ActivityRowModel, feedback?: AtmosphereFeedback) {
  return render(
    <I18nProvider i18n={i18n}>
      <AtmosphereFeedbackProvider value={feedback}>
        <ActivityRow row={row} position={0} />
      </AtmosphereFeedbackProvider>
    </I18nProvider>,
  )
}

function rowOf(entry: TimelineEntry) {
  return toActivityRows(page([entry]), 0, moderationOpts)[0]
}

function renderEntry(entry: TimelineEntry) {
  return renderRow(rowOf(entry))
}

function expectHeader(sentence: string, app?: string) {
  expect(screen.getByText(sentence)).toBeTruthy()
  expect(screen.queryByText('View all')).toBeNull()
  if (app) {
    expect(screen.getByText(app, {exact: false})).toBeTruthy()
  } else {
    expect(screen.getByText('1h')).toBeTruthy()
  }
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('ActivityRow', () => {
  it.each([true, false])(
    'only sends clickthrough and share feedback inside a recommendation scope: %s',
    inScope => {
      const feedback = jest.fn()
      const row = rowOf(
        item({actor: debbie, collection: NSID.document, view: article()}),
      )
      renderRow(row, inScope ? feedback : undefined)
      fireEvent.press(screen.getByTestId('documentCard'))
      fireEvent(screen.getByTestId('documentCard'), 'longPress')
      if (inScope) {
        expect(feedback.mock.calls).toEqual([
          ['app.bsky.feed.defs#clickthroughItem'],
          ['app.bsky.feed.defs#interactionShare'],
        ])
      } else {
        expect(feedback).not.toHaveBeenCalled()
      }
    },
  )

  it('masks a card the user can click through until they reveal it', () => {
    renderEntry(
      item({
        actor: debbie,
        collection: NSID.document,
        view: article(undefined, {labels: [label('!warn')]}),
      }),
    )
    expectHeader('Debbie Ridpath Ohi published an article', 'Leaflet')
    expect(screen.queryByTestId('documentCard')).toBeNull()
    fireEvent.press(screen.getByTestId('activityContentMask'))
    expect(screen.getByTestId('documentCard')).toBeTruthy()
  })

  it('renders a published article with its recommends', () => {
    renderEntry(
      item({
        actor: debbie,
        collection: NSID.document,
        view: article(),
        relatedActivity: related([danielle, caelin, paul]),
      }),
    )
    expectHeader('Debbie Ridpath Ohi published an article', 'Leaflet')
    // The card names them in its social proof.
    expect(mockDocumentCard).toHaveBeenLastCalledWith(
      expect.objectContaining({
        recommenders: expect.objectContaining({
          actors: [danielle, caelin, paul],
          actorCount: 3,
        }),
      }),
    )
  })

  const mutedCaelin = {...caelin, viewer: {muted: true}}
  describe.each([
    [NSID.recommend, article('caelin.pckt.blog'), 'recommended an article'],
    [NSID.subscription, publication(), 'subscribed to a publication'],
  ])('a %s subject group', (collection, view, verb) => {
    it.each([
      [[danielle, caelin], 'Danielle Yuhan and caelin', 2],
      [[danielle, caelin, paul], 'Danielle Yuhan, caelin, and 1 other', 2],
      [
        [danielle, caelin, paul, eric],
        'Danielle Yuhan, caelin, and 2 others',
        2,
      ],
      // With one nameable actor left, the rest are counted.
      [[danielle, mutedCaelin, paul], 'Danielle Yuhan, Paul, and 1 other', 2],
      [[danielle, mutedCaelin], 'Danielle Yuhan and 1 other', 1],
    ])('names up to two actors: %#', (actors, names, linkCount) => {
      renderRow(
        toActivityRows(
          // The group's own profiles, so a muted one replaces the plain one.
          page([subjectGroup({actors, collection, view})], actors),
          0,
          moderationOpts,
        )[0],
      )
      expectHeader(`${names} ${verb}`)
      // Only the names are links.
      expect(screen.getAllByRole('link')).toHaveLength(linkCount)
      expect(screen.getByRole('link', {name: 'Danielle Yuhan'})).toBeTruthy()
    })
  })

  it('counts the recommended articles, not recommends', () => {
    renderEntry(
      actorGroup({
        actor: eric,
        collection: NSID.recommend,
        view: article('paul.pckt.blog'),
        count: 16,
      }),
    )
    expectHeader('Eric recommended 16 articles')
  })

  it('names the app of the newest article in a published group', () => {
    renderEntry(
      actorGroup({
        actor: eric,
        collection: NSID.document,
        view: article('paul.pckt.blog'),
        count: 3,
      }),
    )
    expectHeader('Eric published 3 articles', 'pckt')
  })

  describe.each([
    [NSID.document, article(), 'published 3 articles'],
    [NSID.recommend, article(), 'recommended 3 articles'],
    [NSID.subscription, publication(), 'subscribed to 3 publications'],
    [NSID.gallery, gallery(), 'posted 3 galleries'],
  ])('a %s actor group', (collection, view, sentence) => {
    it('links its count to every item in the group, and logs it', () => {
      const row = rowOf(actorGroup({actor: eric, collection, view, count: 3}))
      if (row.kind !== 'card') throw new Error('Expected a card')
      render(
        <I18nProvider i18n={i18n}>
          <AtmosphereMetricsScope tab="combined" surface="tab" isActive>
            <ActivityRow row={row} position={0} />
          </AtmosphereMetricsScope>
        </I18nProvider>,
      )
      expect(screen.getByText(`Eric ${sentence}`)).toBeTruthy()
      const link = screen.getByTestId('activityGroupLink')
      expect(link).toHaveTextContent(sentence.split(' ').slice(-2).join(' '))
      expect(row.subjectUris).toHaveLength(3)
      expect(link.props.accessibilityValue).toEqual({
        text: makeActivityListLink(row.subjectUris!),
      })
      fireEvent.press(link)
      expect(mockMetric).toHaveBeenCalledWith(
        'atmosphere:activity:group:viewAll',
        {
          tab: 'combined',
          surface: 'tab',
          subjectCount: 3,
          position: 0,
          activityCollection: collection,
          source: 'sentence',
        },
      )
    })

    it('doesn’t link the count of one item', () => {
      const entry = actorGroup({
        actor: eric,
        collection,
        view,
        count: 2,
      }) as app.bsky.unspecced.getAtmosphereTimelineV2.ActivityActorGroup
      // Two activities on the same item, e.g. a recommend redone.
      const subject = entry.activities[0].subject
      renderEntry({
        ...entry,
        activities: entry.activities.map(a => ({...a, subject})),
      } as TimelineEntry)
      expect(
        screen.getByText(`Eric ${sentence.replace('3', '2')}`),
      ).toBeTruthy()
      expect(screen.queryByTestId('activityGroupLink')).toBeNull()
    })
  })

  it('shows only the time for an unrecognized publisher', () => {
    renderEntry(
      item({
        actor: debbie,
        collection: NSID.document,
        view: article('blog.example.com'),
      }),
    )
    expectHeader('Debbie Ridpath Ohi published an article')
  })

  it('never names an app for a subscription', () => {
    renderEntry(
      item({actor: eric, collection: NSID.subscription, view: publication()}),
    )
    expectHeader('Eric subscribed to a publication')
  })

  it('renders a posted gallery with PhotoCard', () => {
    const view = gallery()
    renderEntry(item({actor: manton, collection: NSID.gallery, view}))
    expectHeader('Manton Reece posted a gallery', 'Grain')
    expect(jest.mocked(PhotoCard).mock.calls[0]?.[0].view).toBe(view)
  })

  it('renders a warning for unrenderable entries', () => {
    renderRow({kind: 'warning', key: 'x', reason: 'missing-actor'})
    expect(
      screen.getByText('This activity can’t be shown right now.'),
    ).toBeTruthy()
  })
})
