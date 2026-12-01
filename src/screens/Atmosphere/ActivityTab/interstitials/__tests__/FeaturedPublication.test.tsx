import {render} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {FeaturedPublication} from '../FeaturedPublication'

const mockCard = jest.fn<
  null,
  [
    {
      view: app.bsky.embed.external.ViewArticlePublication
      onPressCallback?: (source: 'card' | 'cta') => void
    },
  ]
>(() => null)
const mockLogPress = jest.fn()

jest.mock('#/alf', () => ({atoms: new Proxy({}, {get: () => ({})})}))
jest.mock('#/screens/Atmosphere/metrics/context', () => ({
  AtmosphereContentItem: ({children}: {children: React.ReactNode}) => children,
  useLogContentPress: () => mockLogPress,
}))
jest.mock('#/components/atmosphere/StandardSite/PublicationCard', () => ({
  PublicationCard: (props: Parameters<typeof mockCard>[0]) => mockCard(props),
}))
const publication: app.bsky.embed.external.ViewArticlePublication = {
  uri: 'https://example.com/pub',
  title: 'Test publication',
  description: 'A description',
}

it('hands the card its original view and logs presses', () => {
  render(<FeaturedPublication publication={publication} position={0} />)

  const props = mockCard.mock.calls[0][0]
  expect(props.view).toBe(publication)
  props.onPressCallback?.('card')
  expect(mockLogPress).toHaveBeenCalledWith('external', 'card')
})
