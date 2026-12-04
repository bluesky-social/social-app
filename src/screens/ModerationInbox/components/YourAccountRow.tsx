import {AtUri, isAtUriString} from '@atproto/syntax'
import {useLingui} from '@lingui/react/macro'

import {
  type ActionedSubject,
  useActionedSubjectLabels,
} from './hooks/useActionedSubjectLabels'
import {ReportRow} from './ReportRow'
import {isAppealDecision} from './util/accountActions'

export function YourAccountRow({
  item,
  unread,
}: {
  item: ActionedSubject
  unread: boolean
}) {
  const {t: l} = useLingui()
  const action = item.latestAction
  const labels = useActionedSubjectLabels(item)
  const appeal = item.appeal
  const isAccount = 'did' in item.subject
  const isPost =
    'uri' in item.subject &&
    isAtUriString(item.subject.uri, {strict: false}) &&
    new AtUri(item.subject.uri).collection === 'app.bsky.feed.post'
  const status =
    isAccount && item.enforcement.state === 'takendown'
      ? l`Your account is suspended`
      : isAccount && item.enforcement.state === 'suspended'
        ? l`Your account is temporarily suspended`
        : undefined
  const newerAction =
    appeal?.state === 'resolved' &&
    appeal.resolvedAt &&
    action &&
    Date.parse(action.createdAt) > Date.parse(appeal.resolvedAt)
  const resolvedAppeal =
    appeal?.state === 'resolved' && !!appeal.resolvedAt && !newerAction
  const appealedAction =
    appeal && 'appealedAction' in appeal ? appeal.appealedAction : undefined
  const resolutionAction =
    appeal && 'resolutionAction' in appeal ? appeal.resolutionAction : undefined
  const restored =
    resolvedAppeal &&
    appeal.outcome === 'approved' &&
    resolutionAction === 'takedownReversed' &&
    (isAccount ? !status : item.enforcement.state !== 'removed')
  const unchangedSuspension =
    isAccount &&
    !!status &&
    resolvedAppeal &&
    appeal.outcome === 'denied' &&
    appealedAction === 'takedown'
  const fallbackToAppeal =
    resolvedAppeal &&
    !status &&
    item.enforcement.state !== 'removed' &&
    (!action ||
      action.type === 'communicationSent' ||
      (appeal.outcome === 'approved' &&
        (action.type === 'contentRemoved' ||
          action.type === 'accountSuspended' ||
          action.type === 'accountTakedown')))
  const appealStatus =
    appeal?.state === 'pending'
      ? l`Appeal under review`
      : appeal?.state === 'resolved' &&
          (!newerAction || !action || !isAppealDecision(action))
        ? newerAction
          ? appeal.outcome === 'approved'
            ? l`Previous appeal approved`
            : appeal.outcome === 'denied'
              ? l`Previous appeal denied`
              : l`Previous appeal resolved`
          : appeal.outcome === 'approved'
            ? l`Appeal approved`
            : unchangedSuspension
              ? l`Appeal reviewed`
              : appeal.outcome === 'denied'
                ? l`Appeal denied`
                : l`Appeal reviewed`
        : undefined
  const subject =
    'did' in item.subject && typeof item.subject.did === 'string'
      ? item.subject.did
      : 'uri' in item.subject && typeof item.subject.uri === 'string'
        ? item.subject.uri
        : undefined

  const rowTitle = restored
    ? isAccount
      ? l`Your account was restored`
      : isPost
        ? l`Your removed post has been restored`
        : l`Your content was restored`
    : unchangedSuspension
      ? l`Account suspension unchanged`
      : fallbackToAppeal
        ? l`Appeal reviewed`
        : (status ?? labels?.subject)
  if (!subject || !rowTitle) return null

  const useAppealDate = restored || unchangedSuspension || fallbackToAppeal
  const dateEnd =
    status || useAppealDate
      ? undefined
      : (action?.reversedAt ?? action?.expiresAt)

  return (
    <ReportRow
      subject={rowTitle}
      action={
        appealStatus === rowTitle
          ? undefined
          : (appealStatus ?? (status ? undefined : labels?.summary))
      }
      date={
        new Date(
          useAppealDate
            ? appeal.resolvedAt!
            : status
              ? item.updatedAt
              : (action?.createdAt ?? item.updatedAt),
        )
      }
      dateEnd={dateEnd ? new Date(dateEnd) : undefined}
      dateLabel={status && !useAppealDate ? l`Updated` : undefined}
      to={{
        screen: 'ModerationInboxNoticeDetails',
        params: {
          moderationService: item.src,
          subject,
        },
      }}
      unread={unread}
    />
  )
}
