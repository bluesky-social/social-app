import {router} from '#/routes'
import {moderationPushDestination, parseModerationPush} from '../moderation'

const base = {
  reason: 'moderation-inbox',
  version: '1',
  recipientDid: 'did:plc:bbbbbbbbbbbbbbbbbbbbbbbb',
  serviceDid: 'did:plc:aaaaaaaaaaaaaaaaaaaaaaaa',
}

describe('moderation push routing', () => {
  it('routes reports by report ID', () => {
    const payload = parseModerationPush({
      ...base,
      section: 'reports',
      reportId: '42',
    })
    expect(payload && moderationPushDestination(payload)).toEqual({
      name: 'ModerationInboxReportDetails',
      params: {moderationService: base.serviceDid, id: '42'},
    })
  })

  it('routes a subject belonging to the recipient', () => {
    const subject = `at://${base.recipientDid}/app.bsky.feed.post/3abc`
    const payload = parseModerationPush({...base, section: 'subjects', subject})
    expect(payload && moderationPushDestination(payload)).toEqual({
      name: 'ModerationInboxNoticeDetails',
      params: {moderationService: base.serviceDid, subject},
    })
  })

  it('routes standing changes to the account status dialog', () => {
    const payload = parseModerationPush({...base, section: 'accountStatus'})
    expect(payload && moderationPushDestination(payload)).toEqual({
      name: 'ModerationInbox',
      params: {tab: 'account', status: 'open'},
    })
  })

  it('preserves the account status action when building and parsing a URL', () => {
    const payload = parseModerationPush({...base, section: 'accountStatus'})
    if (!payload) throw new Error('Expected a valid account status push')
    const destination = moderationPushDestination(payload)
    const path = router.matchName(destination.name)?.build(destination.params)

    expect(path).toBe('/moderation/inbox?tab=account&status=open')
    if (!path) throw new Error('Expected an account status URL')
    expect(router.matchPath(path)).toEqual([
      'ModerationInbox',
      {tab: 'account', status: 'open'},
    ])
  })

  it('rejects malformed or foreign targets', () => {
    expect(
      parseModerationPush({...base, version: '2', section: 'accountStatus'}),
    ).toBeNull()
    expect(
      parseModerationPush({...base, section: 'reports', reportId: '0'}),
    ).toBeNull()
    expect(
      parseModerationPush({...base, section: 'reports', reportId: '1/other'}),
    ).toBeNull()
    expect(
      parseModerationPush({
        ...base,
        section: 'subjects',
        subject: 'did:plc:cccccccccccccccccccccccc',
      }),
    ).toBeNull()
    expect(
      parseModerationPush({
        ...base,
        section: 'subjects',
        subject:
          'at://did:plc:cccccccccccccccccccccccc/app.bsky.feed.post/3abc',
      }),
    ).toBeNull()
    expect(
      parseModerationPush({
        ...base,
        serviceDid: 'https://example.com',
        section: 'accountStatus',
      }),
    ).toBeNull()
  })
})
