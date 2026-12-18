import {render, screen} from '@testing-library/react-native'

import {type app} from '#/lexicons'
import {PublicationIcon} from '../PublicationIcon'

jest.mock('#/alf', () => ({
  atoms: new Proxy({}, {get: () => ({})}),
  useTheme: () => ({atoms: new Proxy({}, {get: () => ({})})}),
}))
jest.mock('#/state/preferences/moderation-opts', () => ({
  useModerationOpts: () => undefined,
}))
jest.mock('#/components/MediaInsetBorder', () => ({
  MediaInsetBorder: () => null,
}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/view/com/util/UserAvatar', () => {
  const {View} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {
    UserAvatar: ({avatar}: {avatar: string}) => (
      <View testID="userAvatar" accessibilityValue={{text: avatar}} />
    ),
  }
})

const view = {
  uri: 'https://example.com',
  title: 'Field Notes',
  description: '',
} satisfies app.bsky.embed.external.ViewArticlePublication
const logo = 'https://example.com/logo.jpg'
const avatar = 'https://example.com/avatar.jpg'
const author: app.bsky.actor.defs.ProfileViewBasic = {
  did: 'did:plc:owner',
  handle: 'owner.test',
  avatar,
}

it('prefers the logo', () => {
  render(<PublicationIcon view={{...view, logo}} size={56} author={author} />)

  expect(screen.getByTestId('userAvatar').props.accessibilityValue).toEqual({
    text: logo,
  })
})

it('falls back to the author avatar without a logo', () => {
  render(<PublicationIcon view={view} size={56} author={author} />)

  expect(screen.getByTestId('userAvatar').props.accessibilityValue).toEqual({
    text: avatar,
  })
})

it('falls back to the initial without an author avatar', () => {
  render(
    <PublicationIcon
      view={view}
      size={56}
      author={{...author, avatar: undefined}}
    />,
  )

  expect(screen.queryByTestId('userAvatar')).toBeNull()
  expect(screen.getByText('F')).toBeTruthy()
})
