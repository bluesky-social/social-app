import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {
  actorGroup,
  eric,
  gallery,
  label,
  moderationOpts,
  NSID,
  page,
  publication,
} from '#/screens/Atmosphere/ActivityTab/__tests__/fixtures'
import {ActivityGroupList} from '#/screens/Atmosphere/ActivityTab/components/ActivityGroupList'
import {getActivityGroupLayout} from '#/screens/Atmosphere/ActivityTab/data/groupLayout'
import {makeActivityListLink} from '#/screens/Atmosphere/ActivityTab/data/links'
import {
  type TimelineEntry,
  toActivityRows,
} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {AtmosphereMetricsScope} from '#/components/atmosphere/metrics/context'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {Document} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'
import {PublicationIcon} from '#/components/atmosphere/standardSite/PublicationIcon'

const mockMetric = jest.fn()
const mockTap = jest.fn()

jest.mock('#/features/feedFeedback', () => ({useFeedFeedbackCore: jest.fn()}))
// Masks blurred cards; the "more" row leaves them out instead.
jest.mock(
  '#/screens/Atmosphere/ActivityTab/components/ActivityContentHider',
  () => ({
    ActivityContentHider: ({children}: {children: React.ReactNode}) => children,
  }),
)
jest.mock('#/analytics', () => ({
  useAnalytics: () => ({metric: mockMetric}),
}))
jest.mock('#/lib/haptics', () => ({
  useHaptics: () => ({tap: mockTap}),
}))
jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({
    atoms: new Proxy({}, {get: () => ({})}),
    palette: new Proxy({}, {get: () => '#000'}),
  }),
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/Link', () => {
  const {Pressable} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    Link: ({
      children,
      to,
      label,
      testID,
      onPress,
    }: {
      children:
        React.ReactNode | ((state: {hovered: boolean}) => React.ReactNode)
      to: string
      label: string
      testID?: string
      onPress?: () => void
    }) => (
      <Pressable
        testID={testID}
        accessibilityRole="link"
        accessibilityLabel={label}
        accessibilityHint=""
        accessibilityValue={{text: to}}
        onPress={onPress}>
        {typeof children === 'function' ? children({hovered: false}) : children}
      </Pressable>
    ),
  }
})
jest.mock('#/components/atmosphere/standardSite/Document', () => ({
  Document: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/standardSite/PublicationCard', () => ({
  PublicationCard: jest.fn(() => null),
}))
jest.mock('expo-image', () => ({Image: jest.fn(() => null)}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/atmosphere/PhotoCard', () => ({
  PhotoCard: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/standardSite/PublicationIcon', () => ({
  PublicationIcon: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/CardBackgroundTint', () => ({
  CardBackgroundTint: () => null,
  useCardBackgroundColor: () => undefined,
}))
jest.mock('#/components/icons/Chevron', () => ({
  ChevronRight_Stroke2_Corner0_Rounded: () => null,
}))
jest.mock('#/components/icons/Arrow', () => ({
  ArrowRight_Stroke2_Corner0_Rounded: () => null,
}))

i18n.loadAndActivate({locale: 'en', messages: {}})

function named(title: string) {
  return {
    ...publication(),
    uri: `https://${title.toLowerCase()}.leaflet.pub` as const,
    title,
  }
}

/** Renders the list for an actor group, and returns its row and items. */
function renderGroup(entry: TimelineEntry) {
  const [row] = toActivityRows(page([entry]), 0, moderationOpts)
  const layout = row.kind === 'card' && getActivityGroupLayout(row)
  if (row.kind !== 'card' || !row.groupItems || !layout) {
    throw new Error('expected a group')
  }
  render(
    <I18nProvider i18n={i18n}>
      <AtmosphereMetricsScope tab="combined" surface="tab" isActive>
        <ActivityGroupList row={row} layout={layout} position={0} />
      </AtmosphereMetricsScope>
    </I18nProvider>,
  )
  const [lead, ...rest] = row.groupItems
  return {row, lead, rest}
}

beforeEach(() => {
  jest.clearAllMocks()
})

describe('ActivityGroupList', () => {
  it('counts, names and shows the other publications, and opens them all', () => {
    const {row, lead, rest} = renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.subscription,
        view: named('Alpha'),
        moreViews: [named('Beta'), named('Gamma'), named('Delta')],
        count: 7,
      }),
    )
    expect(PublicationCard).not.toHaveBeenCalled()
    expect(screen.getByTestId('activityGroupListTitle').props.children).toBe(
      '6 more publications',
    )
    // Two are named; the count covers the others, hydrated or not.
    const [first, second] = rest.map(item => item.content.view.title)
    expect(screen.getByTestId('activityGroupListNames').props.children).toBe(
      `${first}, ${second} and 4 more`,
    )
    expect(PublicationIcon).toHaveBeenCalledTimes(3)
    expect(
      screen.getByTestId('activityGroupListMore').props.accessibilityValue,
    ).toEqual({
      text: makeActivityListLink(
        row.subjectUris!.filter(uri => uri !== lead.uri),
      ),
    })
  })

  it('counts a blurred item, but doesn’t name or show it', () => {
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.subscription,
        view: named('Alpha'),
        moreViews: [
          {...named('Blurred'), labels: [label('!warn')]},
          named('Clear'),
        ],
        count: 3,
      }),
    )
    expect(screen.getByTestId('activityGroupListTitle').props.children).toBe(
      '2 more publications',
    )
    expect(screen.getByTestId('activityGroupListNames').props.children).toBe(
      'Clear and 1 more',
    )
    expect(PublicationIcon).toHaveBeenCalledTimes(1)
  })

  it('shows the only other publication as a compact card', () => {
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.subscription,
        view: named('Alpha'),
        moreViews: [named('Beta')],
        count: 2,
      }),
    )
    expect(jest.mocked(PublicationCard).mock.calls[0][0]).toMatchObject({
      variant: 'compact',
      view: {title: 'Beta'},
    })
    expect(screen.queryByTestId('activityGroupMore')).toBeNull()
  })

  it('shows a compact gallery, then a row with photos for the rest', () => {
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.gallery,
        view: gallery(),
        moreViews: [gallery(), gallery()],
        count: 5,
      }),
    )
    expect(PhotoCard).toHaveBeenCalledTimes(1)
    expect(Document).not.toHaveBeenCalled()
    expect(screen.getByTestId('activityGroupListTitle').props.children).toBe(
      '3 more galleries',
    )
    expect(screen.getByTestId('activityGroupListImages')).toBeTruthy()
  })

  it('logs opening the rest of the group', () => {
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.subscription,
        view: named('Alpha'),
        moreViews: [named('Beta')],
        count: 5,
      }),
    )
    fireEvent.press(screen.getByTestId('activityGroupListMore'))
    expect(mockTap).toHaveBeenCalledTimes(1)
    expect(mockMetric).toHaveBeenCalledWith(
      'atmosphere:activity:group:viewAll',
      {
        tab: 'combined',
        surface: 'tab',
        subjectCount: 4,
        position: 0,
        activityCollection: NSID.subscription,
        source: 'moreRow',
      },
    )
  })
})
