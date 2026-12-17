import {i18n} from '@lingui/core'
import {I18nProvider} from '@lingui/react'
import {render, screen} from '@testing-library/react-native'

import * as ActionButton from '#/components/atmosphere/ActionButton'
import {type app} from '#/lexicons'

jest.mock('react-native-reanimated', () => ({useReducedMotion: () => false}))
jest.mock('#/components/Typography', () => {
  const {Text} =
    jest.requireActual<typeof import('react-native')>('react-native')
  return {Text}
})
jest.mock('#/components/AvatarStack', () => {
  const {Text} = jest.requireActual('react-native')
  return {
    AvatarStack: ({profiles}: {profiles: {did: string}[]}) =>
      profiles.map(profile => <Text key={profile.did}>{profile.did}</Text>),
  }
})

const profiles = ['a', 'b', 'c'].map(
  (name): app.bsky.actor.defs.ProfileViewBasic => ({
    did: `did:plc:${name}`,
    handle: `${name}.test`,
  }),
)

i18n.loadAndActivate({locale: 'en', messages: {}})

function renderPile(count?: number) {
  render(
    <I18nProvider i18n={i18n}>
      <ActionButton.Root label="Recommend">
        <ActionButton.FacePile profiles={profiles} count={count} />
      </ActionButton.Root>
    </I18nProvider>,
  )
}

describe('ActionButton.FacePile', () => {
  it('shows every face when they are everyone', () => {
    renderPile()
    expect(screen.getByText('did:plc:c')).toBeTruthy()
    expect(screen.queryByText(/^\+/)).toBeNull()
  })

  it('counts everyone left over, not just the sampled profiles', () => {
    renderPile(10)
    expect(screen.queryByText('did:plc:c')).toBeNull()
    expect(screen.getByText('+8')).toBeTruthy()
  })
})
