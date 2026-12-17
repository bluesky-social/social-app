import {render} from '@testing-library/react-native'

import {tools} from '#/lexicons'
import {type ActionedSubject} from './hooks/useActionedSubjectLabels'
import {YourAccountRow} from './YourAccountRow'

const mockReportRow = jest.fn()

jest.mock('@lingui/react', () => ({
  useLingui: () => ({_: (message: {message: string}) => message.message}),
}))
jest.mock('./hooks/useActionedSubjectLabels', () => ({
  useActionedSubjectLabels: (item: ActionedSubject) => ({
    subject:
      item.latestAction?.type === 'contentRemoved'
        ? 'Your post was removed'
        : 'An email was sent about your account',
  }),
}))
jest.mock('./ReportRow', () => ({
  ReportRow: (props: unknown) => {
    mockReportRow(props)
    return null
  },
}))

it('shows the appeal result without misidentifying later or unrelated actions', () => {
  const did = 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa'
  const base = {
    src: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
    subject: {$type: 'com.atproto.admin.defs#repoRef', did},
    enforcement: {state: 'none'},
    updatedAt: '2026-12-04T18:58:00.000Z',
    latestAction: {
      id: 1,
      type: 'communicationSent',
      createdAt: '2026-12-04T17:36:00.000Z',
    },
    appeal: tools.ozone.inbox.defs.appealView.parse({
      state: 'resolved',
      outcome: 'approved',
      resolvedAt: '2026-12-04T18:58:00.000Z',
      appealedAction: 'takedown',
      resolutionAction: 'takedownReversed',
    }),
  }
  const check = (item: object, subject: string, action: string | undefined) => {
    const screen = render(
      <YourAccountRow item={item as ActionedSubject} unread />,
    )
    expect(mockReportRow).toHaveBeenLastCalledWith(
      expect.objectContaining({subject, action}),
    )
    screen.unmount()
  }

  check(base, 'Your account was restored', 'Appeal approved')
  check(
    {
      ...base,
      enforcement: {state: 'suspended'},
      appeal: {...base.appeal, outcome: 'denied', resolutionAction: undefined},
    },
    'Account suspension unchanged',
    'Appeal reviewed',
  )
  check(
    {
      ...base,
      enforcement: {state: 'suspended'},
      appeal: {
        ...base.appeal,
        appealedAction: 'label',
        outcome: 'denied',
        resolutionAction: undefined,
      },
    },
    'Your account is temporarily suspended',
    'Appeal denied',
  )
  check(
    {
      ...base,
      subject: {
        $type: 'com.atproto.repo.strongRef',
        uri: `at://${did}/app.bsky.feed.post/3abc`,
        cid: 'bafyreia',
      },
    },
    'Your removed post has been restored',
    'Appeal approved',
  )
  check(
    {
      ...base,
      appeal: {
        ...base.appeal,
        appealedAction: 'label',
        resolutionAction: 'labelRemoved',
      },
    },
    'Appeal reviewed',
    'Appeal approved',
  )
  check(
    {
      ...base,
      subject: {
        $type: 'com.atproto.repo.strongRef',
        uri: `at://${did}/app.bsky.feed.post/3abc`,
        cid: 'bafyreia',
      },
      enforcement: {state: 'removed'},
      latestAction: {...base.latestAction, type: 'contentRemoved'},
      appeal: {
        ...base.appeal,
        appealedAction: 'label',
        resolutionAction: 'labelRemoved',
      },
    },
    'Your post was removed',
    'Appeal approved',
  )
  check(
    {
      ...base,
      enforcement: {state: 'suspended'},
      latestAction: {
        ...base.latestAction,
        type: 'accountSuspended',
        createdAt: '2026-12-04T19:00:00.000Z',
      },
    },
    'Your account is temporarily suspended',
    undefined,
  )
})
