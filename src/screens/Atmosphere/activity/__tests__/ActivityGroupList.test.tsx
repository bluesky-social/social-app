import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {fireEvent, render, screen} from '@testing-library/react-native'

import {makeActivityListLink} from '#/screens/Atmosphere/activity/links'
import {AtmosphereMetricsScope} from '#/screens/Atmosphere/metrics/context'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {Document} from '#/components/atmosphere/StandardSite/Document'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import {ActivityGroupList} from '../components/ActivityGroupList'
import {type TimelineEntry, toActivityRows} from '../rows'
import {
  actorGroup,
  article,
  eric,
  gallery,
  label,
  moderationOpts,
  NSID,
  page,
  publication,
} from './fixtures'

const mockMetric = jest.fn()
const mockTap = jest.fn()

jest.mock('#/features/feedFeedback', () => ({useFeedFeedbackCore: jest.fn()}))
// Masks blurred cards; the row for publications leaves them out instead.
jest.mock('../components/ActivityContentHider', () => ({
  ActivityContentHider: ({children}: {children: React.ReactNode}) => children,
}))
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
jest.mock('#/components/atmosphere/StandardSite/Document', () => ({
  Document: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/PhotoCard', () => ({
  PhotoCard: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/StandardSite/PublicationIcon', () => ({
  PublicationIcon: jest.fn(() => null),
}))
jest.mock('#/components/atmosphere/CardBackgroundTint', () => ({
  CardBackgroundTint: () => null,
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
  if (row.kind !== 'card' || !row.groupItems) {
    throw new Error('expected a group')
  }
  render(
    <I18nProvider i18n={i18n}>
      <AtmosphereMetricsScope tab="combined" surface="tab" isActive>
        <ActivityGroupList row={row} groupItems={row.groupItems} position={0} />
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

  it('names the only other publication without counting more', () => {
    const {rest} = renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.subscription,
        view: named('Alpha'),
        moreViews: [named('Beta')],
        count: 2,
      }),
    )
    expect(screen.getByTestId('activityGroupListTitle').props.children).toBe(
      '1 more publication',
    )
    expect(screen.getByTestId('activityGroupListNames').props.children).toBe(
      rest[0].content.view.title,
    )
  })

  it('counts a blurred publication, but doesn’t name or show it', () => {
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

  it('lists articles with an image as cards, and one row for the others', () => {
    const {rest} = renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.document,
        view: article('a.pckt.blog', {image: 'https://cdn.example.com/a.jpg'}),
        moreViews: [
          article('b.pckt.blog', {
            title: 'Pictured',
            image: 'https://cdn.example.com/b.jpg',
          }),
          article('c.pckt.blog', {title: 'Plain'}),
          article('d.pckt.blog', {title: 'Plainer'}),
        ],
        count: 5,
      }),
    )
    expect(Document).toHaveBeenCalledTimes(1)
    expect(jest.mocked(Document).mock.calls[0][0]).toMatchObject({
      variant: 'compact',
      view: {title: 'Pictured'},
    })
    // Two hydrated text-only articles, and one that isn't hydrated.
    expect(screen.getByTestId('activityGroupListTitle').props.children).toBe(
      '3 more articles',
    )
    const plain = rest
      .map(item => item.content.view.title)
      .filter(title => title !== 'Pictured')
    expect(screen.getByTestId('activityGroupListNames').props.children).toBe(
      `${plain[0]}, ${plain[1]} and 1 more`,
    )
    expect(PublicationIcon).toHaveBeenCalledTimes(2)
  })

  it('shows the icon of a publication the articles share once', () => {
    const publisher = {...publication(), uri: 'https://blog.test' as const}
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.document,
        view: article('a.pckt.blog'),
        moreViews: [
          article('b.pckt.blog', {publisher}),
          article('c.pckt.blog', {publisher}),
        ],
        count: 3,
      }),
    )
    expect(PublicationIcon).toHaveBeenCalledTimes(1)
  })

  it('lists only cards when every other article has an image', () => {
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.document,
        view: article('a.pckt.blog', {image: 'https://cdn.example.com/a.jpg'}),
        moreViews: [
          article('b.pckt.blog', {image: 'https://cdn.example.com/b.jpg'}),
        ],
        count: 2,
      }),
    )
    expect(Document).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('activityGroupListMore')).toBeNull()
  })

  it('keeps compact cards for galleries', () => {
    renderGroup(
      actorGroup({
        actor: eric,
        collection: NSID.gallery,
        view: gallery(),
        moreViews: [gallery()],
        count: 2,
      }),
    )
    expect(PhotoCard).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('activityGroupListTitle')).toBeNull()
  })

  it('logs opening the rest of the publications', () => {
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
    expect(mockMetric).toHaveBeenCalledWith('atmosphere:activity:viewAll', {
      tab: 'combined',
      surface: 'tab',
      subjectCount: 4,
      collection: NSID.subscription,
      source: 'moreRow',
    })
  })
})
