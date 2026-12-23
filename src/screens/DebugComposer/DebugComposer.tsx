import {useRef, useState} from 'react'
import {View} from 'react-native'

import {uploadBlob} from '#/lib/api/upload-blob'
import {useRequireAltTextEnabled} from '#/state/preferences'
import {
  type SessionAccount,
  useAppviewClient,
  useChatClient,
  usePdsClient,
  useSession,
} from '#/state/session'
import {DraftControls} from '#/screens/DebugComposer/components/DraftControls'
import {GateControls} from '#/screens/DebugComposer/components/GateControls'
import {PlanSection} from '#/screens/DebugComposer/components/PlanSection'
import {PostCard} from '#/screens/DebugComposer/components/PostCard'
import {SessionControls} from '#/screens/DebugComposer/components/SessionControls'
import {StateSummary} from '#/screens/DebugComposer/components/StateSummary'
import {StatusBadgeText} from '#/screens/DebugComposer/components/StatusBadge'
import {type PlanSummary} from '#/screens/DebugComposer/summarizeThreadPlan'
import {usePlanRunner} from '#/screens/DebugComposer/usePlanRunner'
import {
  type TesterSession,
  useTesterSession,
} from '#/screens/DebugComposer/useTesterSession'
import {atoms as a, useTheme} from '#/alf'
import * as Admonition from '#/components/Admonition'
import {Button, ButtonText} from '#/components/Button'
import {Divider} from '#/components/Divider'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {
  ThreadStoreProvider,
  useThreadState,
  useThreadStore,
} from '#/features/composer/hooks'
import {type ThreadPlan} from '#/features/composer/planner'
import {hasRetryableCaptionFailure} from '#/features/composer/store/captions'
import {getMediaItems} from '#/features/composer/store/media'
import {
  WritePreconditionError,
  WriteRejectedError,
  writeThreadPlan,
} from '#/features/composer/writer'

type PublishAttempt =
  | {status: 'writing' | 'uncertain'; plan: ThreadPlan}
  | {status: 'published'; plan: ThreadPlan}
  | {status: 'rejected'; plan: ThreadPlan; reason: string}

/**
 * Full composer tester behind Settings > Developer options > Debug Composer,
 * lazy-loaded by the screen in ./index.tsx. It drives the real
 * store/adapters/workers/planner end to end: sessions are isolated and rebuilt
 * from normalized input, media uploads are real, planning remains no-write,
 * and publishing is a separate explicit action. Nothing entered here is saved
 * as a draft.
 *
 * See ./COVERAGE.md for the capability coverage checklist and test IDs.
 */
export default function DebugComposer() {
  const {currentAccount} = useSession()
  /*
   * Uploads need an account-scoped PDS client and URL. Without an account
   * there is nothing honest to supply, so no store is constructed.
   */
  if (!currentAccount) {
    return (
      <View style={[a.p_md]}>
        <Admonition.Admonition type="error">
          Sign in to use the debug composer.
        </Admonition.Admonition>
      </View>
    )
  }
  /* Keyed by account, so no session state carries over to another account. */
  return (
    <DebugComposerSession key={currentAccount.did} account={currentAccount} />
  )
}

function DebugComposerSession({account}: {account: SessionAccount}) {
  const appviewClient = useAppviewClient()
  const chatClient = useChatClient()
  const pdsClient = usePdsClient()
  const analytics = useAnalytics()
  const requireAltTextPreference = useRequireAltTextEnabled()
  const pdsUrl = account.pdsUrl ?? account.service

  const sessionApi = useTesterSession({
    accountDid: account.did,
    resolvers: {appviewClient, chatClient},
    pdsClient,
    pdsUrl,
    analytics,
  })
  const {session} = sessionApi

  /*
   * Local preflight toggle initialized from the user preference, so the
   * required-alt-text planner contract can be exercised both ways without
   * changing account settings.
   */
  const [requireAltText, setRequireAltText] = useState(
    !!requireAltTextPreference,
  )

  const plan = usePlanRunner({
    session,
    requireAltText,
    includeTopics: analytics.features.enabled(analytics.features.TopicsEnable),
    dependencies: {
      did: account.did,
      appviewClient,
      uploadBlob: async ({path, mime}) =>
        (await uploadBlob(pdsClient, path, mime)).blob,
    },
  })

  const planError =
    !plan.isStale && !plan.isPlanning && plan.result && !plan.result.summary.ok
      ? plan.result.summary.error
      : undefined

  return (
    <ThreadStoreProvider store={session.store}>
      <View style={[a.p_md, a.gap_md]} testID="debugComposer">
        <Admonition.Admonition type="info">
          Tester only. Uploads are real and start on add. Planning never writes.
          Publishing needs opt-in. Drafts save only from the Drafts section.
        </Admonition.Admonition>
        <SessionControls {...sessionApi} />
        {/* One saver per session; see DraftControls. */}
        <DraftControls
          key={`drafts-${session.key}`}
          session={session}
          client={appviewClient}
          applyScenario={sessionApi.applyScenario}
        />
        {/*
         * Keying by session remounts every uncontrolled input and drops the
         * previous session's publish attempt on reset or scenario switch.
         */}
        <SessionBody
          key={session.key}
          session={session}
          plan={plan}
          planError={planError}
          requireAltText={requireAltText}
          onChangeRequireAltText={setRequireAltText}
          accountDid={account.did}
        />
      </View>
    </ThreadStoreProvider>
  )
}

/**
 * One session's editing, planning, and publishing UI. It owns the publish
 * attempt, so a reset, scenario switch, or account change starts unlocked.
 */
function SessionBody({
  session,
  plan,
  planError,
  requireAltText,
  onChangeRequireAltText,
  accountDid,
}: {
  session: TesterSession
  plan: ReturnType<typeof usePlanRunner>
  planError?: Extract<PlanSummary, {ok: false}>['error']
  requireAltText: boolean
  onChangeRequireAltText: (value: boolean) => void
  accountDid: string
}) {
  const pdsClient = usePdsClient()
  const [publishAttempt, setPublishAttempt] = useState<PublishAttempt>()
  const publishStartedRef = useRef(false)

  async function publishPlan(plan: ThreadPlan) {
    if (publishStartedRef.current) return
    publishStartedRef.current = true
    setPublishAttempt({status: 'writing', plan})
    try {
      await writeThreadPlan({
        plan,
        pdsClient,
        onError: session.store.reportError,
      })
    } catch (cause) {
      const rejection =
        cause instanceof WriteRejectedError
          ? `The server rejected the write (HTTP ${cause.status})`
          : cause instanceof WritePreconditionError
            ? `The write was refused before sending (${cause.message})`
            : undefined
      if (rejection) {
        /* Nothing was written, so unlock and allow the same plan again. */
        publishStartedRef.current = false
        setPublishAttempt({status: 'rejected', plan, reason: rejection})
        return
      }
      setPublishAttempt({status: 'uncertain', plan})
      session.store.reportPublishUncertain({plan, cause})
      return
    }
    setPublishAttempt({status: 'published', plan})
    /* Only a confirmed write publishes; an uncertain one reports nothing. */
    session.store.reportPublished({plan})
  }

  return (
    <>
      {publishAttempt && <PublishAttemptNotice attempt={publishAttempt} />}
      <Divider />
      <View style={[a.gap_md]}>
        <ThreadSection planError={planError} />
        <Divider />
        <GateControls />
        <Divider />
        <PlanSection
          plan={plan}
          requireAltText={requireAltText}
          onChangeRequireAltText={onChangeRequireAltText}
          accountDid={accountDid}
          publishLocked={
            publishAttempt !== undefined && publishAttempt.status !== 'rejected'
          }
          publishStatus={publishAttempt?.status}
          onPublishPlan={plan => {
            void publishPlan(plan)
          }}
        />
        <Divider />
        <StateSummary />
      </View>
    </>
  )
}

function PublishAttemptNotice({attempt}: {attempt: PublishAttempt}) {
  const t = useTheme()
  const uris = attempt.plan.writes.flatMap(write =>
    write.$type === 'com.atproto.repo.applyWrites#create' && write.rkey
      ? [`at://${attempt.plan.input.repo}/${write.collection}/${write.rkey}`]
      : [],
  )

  return (
    <View testID="debugComposer-publish-status">
      <Admonition.Outer
        type={
          attempt.status === 'uncertain'
            ? 'warning'
            : attempt.status === 'rejected'
              ? 'error'
              : 'info'
        }>
        <Admonition.Row>
          <Admonition.Icon />
          <Admonition.Content>
            <View style={[a.flex_row, a.align_center, a.gap_sm, a.flex_wrap]}>
              <Text style={[a.font_bold]}>Publish</Text>
              <StatusBadgeText
                tone={
                  attempt.status === 'writing'
                    ? 'progress'
                    : attempt.status === 'published'
                      ? 'positive'
                      : attempt.status === 'rejected'
                        ? 'negative'
                        : 'warning'
                }>
                {attempt.status}
              </StatusBadgeText>
            </View>
            <Text style={[a.text_sm]}>
              {attempt.status === 'writing'
                ? 'Publishing the captured plan…'
                : attempt.status === 'published'
                  ? 'The planned records were published.'
                  : attempt.status === 'rejected'
                    ? `${attempt.reason}; nothing was published. You can publish again.`
                    : 'The write failed and its outcome may be uncertain. This exact plan is retained; do not retry or replace it until you check these URIs.'}
            </Text>
            <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
              Repository: {attempt.plan.input.repo}
            </Text>
            <Text
              selectable
              style={[
                a.text_xs,
                a.p_sm,
                a.rounded_sm,
                t.atoms.bg_contrast_50,
                {fontFamily: 'monospace'},
              ]}
              testID="debugComposer-publish-uris">
              {uris.join('\n')}
            </Text>
          </Admonition.Content>
        </Admonition.Row>
      </Admonition.Outer>
    </View>
  )
}

/** The ordered post editors plus thread-level actions. */
function ThreadSection({
  planError,
}: {
  planError?: Extract<PlanSummary, {ok: false}>['error']
}) {
  const t = useTheme()
  const store = useThreadStore()
  const state = useThreadState()
  const postIds = Object.keys(state.posts)

  let retryableFailureCount = 0
  for (const post of Object.values(state.posts)) {
    for (const item of getMediaItems({media: post.attachments.media})) {
      if (item.kind === 'gif') continue
      /* Same rule as retryAllFailedUploads: the file or any caption. */
      const fileFailed = item.upload.state === 'failed' && item.upload.retryable
      const captionFailed =
        item.kind === 'video' && hasRetryableCaptionFailure({item})
      if (fileFailed || captionFailed) retryableFailureCount += 1
    }
  }

  return (
    <View style={[a.gap_md]}>
      <View
        style={[
          a.flex_row,
          a.align_center,
          a.justify_between,
          a.flex_wrap,
          a.gap_sm,
        ]}>
        <Text style={[a.text_md, a.font_bold]}>
          Thread · {postIds.length} {postIds.length === 1 ? 'post' : 'posts'}
        </Text>
        <Button
          label="Retry all failed uploads"
          testID="debugComposer-retry-all"
          size="small"
          color={retryableFailureCount === 0 ? 'secondary' : 'negative_subtle'}
          disabled={retryableFailureCount === 0}
          onPress={() => store.actions.retryAllFailedUploads()}>
          <ButtonText>Retry all failed ({retryableFailureCount})</ButtonText>
        </Button>
      </View>
      {state.replyTo && (
        <View
          style={[
            a.p_sm,
            a.rounded_sm,
            a.border,
            t.atoms.border_contrast_low,
            a.gap_2xs,
          ]}
          testID="debugComposer-reply-target">
          <Text style={[a.text_xs, a.font_bold]}>
            Replying to @{state.replyTo.author.handle}
          </Text>
          <Text emoji style={[a.text_xs]} numberOfLines={2}>
            {state.replyTo.text}
          </Text>
          <Text
            style={[a.text_xs, t.atoms.text_contrast_medium]}
            numberOfLines={1}>
            {state.replyTo.uri}
          </Text>
        </View>
      )}

      {postIds.map((postId, index) => (
        <PostCard
          key={postId}
          postId={postId}
          index={index}
          isLast={index === postIds.length - 1}
          planError={planError?.postId === postId ? planError : undefined}
        />
      ))}

      <View style={[a.flex_row, a.align_center, a.flex_wrap, a.gap_sm]}>
        <Button
          label="Append a post to the thread"
          testID="debugComposer-add-post"
          size="small"
          color="secondary"
          onPress={() => {
            /* Read live state so we append after the current last post. */
            const ids = Object.keys(store.getState().posts)
            const lastId = ids[ids.length - 1]
            if (lastId) store.actions.addPost('after', lastId)
          }}>
          <ButtonText>+ Post</ButtonText>
        </Button>
      </View>
    </View>
  )
}
