import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {
  type AtmosphereFeedback,
  AtmosphereFeedbackProvider,
} from '#/screens/Atmosphere/feedback'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {ActivityRow} from '../components/ActivityRow'
import {getStreamDuration, isLive} from '../components/LivestreamCard'
import {
  type ActivityRow as ActivityRowModel,
  type TimelineEntry,
  toActivityRows,
} from '../rows'
import {
  actorGroup,
  article,
  caelin,
  camp,
  danielle,
  debbie,
  eric,
  gallery,
  item,
  label,
  livestream,
  manton,
  moderationOpts,
  NSID,
  page,
  paul,
  publication,
  related,
  subjectGroup,
} from './fixtures'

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
jest.mock('#/components/atmosphere/StandardSite/Document', () => {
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
jest.mock('#/components/atmosphere/StandardSite/PublicationCard', () => ({
  PublicationCard: () => null,
}))
jest.mock('#/components/atmosphere/AtmosphereCardMenu', () => ({
  AtmosphereCardMenu: () => null,
}))
jest.mock('#/components/atmosphere/PhotoCard', () => ({
  PhotoCard: jest.fn(() => null),
}))
jest.mock('../components/ActivityGroupList', () => ({
  ActivityGroupList: () => null,
}))
jest.mock('../components/LivestreamCard', () => ({
  ...jest.requireActual('../components/LivestreamCard'),
  LivestreamCard: () => null,
}))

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

  it('counts grouped streams while the newest one is live', () => {
    renderEntry(
      actorGroup({
        actor: camp,
        collection: NSID.livestream,
        view: livestream({active: true, endedAt: undefined}),
        count: 3,
      }),
    )

    expectHeader('pdx.atproto.camp is live · 3 livestreams', 'Streamplace')
  })

  it.each([
    [false, 'was live'],
    [true, 'is live'],
  ])('renders a livestream (live: %s)', (live, verb) => {
    renderEntry(
      item({
        actor: camp,
        collection: NSID.livestream,
        view: livestream(live ? {active: true, endedAt: undefined} : {}),
      }),
    )
    // No display name, so the handle stands in.
    expectHeader(`pdx.atproto.camp ${verb}`, 'Streamplace')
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

describe('isLive', () => {
  it('requires an active stream with no endedAt', () => {
    expect(isLive(livestream({active: true, endedAt: undefined}))).toBe(true)
    expect(isLive(livestream({active: true}))).toBe(false)
    expect(isLive(livestream({active: false, endedAt: undefined}))).toBe(false)
  })
})

describe('getStreamDuration', () => {
  it('formats ended streams and skips live or invalid ones', () => {
    expect(
      getStreamDuration('2026-11-09T00:00:00Z', '2026-11-09T03:50:23Z'),
    ).toBe('3:50:23')
    expect(
      getStreamDuration('2026-11-09T00:00:00Z', '2026-11-09T00:04:05Z'),
    ).toBe('4:05')
    expect(getStreamDuration('2026-11-09T00:00:00Z', undefined)).toBeUndefined()
    expect(
      getStreamDuration('2026-11-09T01:00:00Z', '2026-11-09T00:00:00Z'),
    ).toBeUndefined()
  })
})
