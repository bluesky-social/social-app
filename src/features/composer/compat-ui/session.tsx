/*
 * Session ownership and composer behavior for the compat composer: one thread
 * store (plus its draft saver) per composition, and the controller the
 * platform shells and shared UI read through context. UI lives in
 * `shared.tsx` and the platform shells (`Composer.tsx`, `Composer.web.tsx`).
 */
import {
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {Keyboard} from 'react-native'
import {AtUri, type AtUriString} from '@atproto/syntax'
import {RichText} from '@bsky/sdk/richtext'
import {type I18n} from '@lingui/core'
import {msg, plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'
import {nanoid} from 'nanoid/non-secure'

import {uploadBlob} from '#/lib/api/upload-blob'
import {retry} from '#/lib/async/retry'
import {until} from '#/lib/async/until'
import {wait} from '#/lib/async/wait'
import {MAX_DRAFT_GRAPHEME_LENGTH, MAX_GRAPHEME_LENGTH} from '#/lib/constants'
import {useCallOnce} from '#/lib/once'
import {type NavigationProp} from '#/lib/routes/types'
import {cleanError} from '#/lib/strings/errors'
import {isInvalidHandle} from '#/lib/strings/handles'
import {shortenLinks} from '#/lib/strings/rich-text-manip'
import {isBskyPostUrl} from '#/lib/strings/url-helpers'
import {logger} from '#/logger'
import {useDialogStateControlContext} from '#/state/dialogs'
import {emitPostCreated} from '#/state/events'
import {useRequireAltTextEnabled} from '#/state/preferences'
import {
  fromPostLanguages,
  toPostLanguages,
  useLanguagePrefs,
  useLanguagePrefsApi,
} from '#/state/preferences/languages'
import {usePreferencesQuery} from '#/state/queries/preferences'
import {
  useAppviewClient,
  useChatClient,
  usePdsClient,
  useSession,
} from '#/state/session'
import {
  type ComposerOpts,
  type OnPostSuccessData,
  useComposerControls,
} from '#/state/shell/composer'
import {extractLocalRefs} from '#/view/com/composer/drafts/state/api'
import {
  loadDraftMedia,
  useCleanupPublishedDraftMutation,
} from '#/view/com/composer/drafts/state/queries'
import {type DraftSummary} from '#/view/com/composer/drafts/state/schema'
import {revokeAllMediaUrls} from '#/view/com/composer/drafts/state/storage'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {useAnalytics} from '#/analytics'
import {IS_ANDROID} from '#/env'
import {
  composerOptsToInitialStateSync,
  draftToInitialState,
} from '#/features/composer/adapters'
import {pastedMediaToInput} from '#/features/composer/adapters/pastedMedia'
import {type PostTextInputRef} from '#/features/composer/compat-ui/text-input/PostTextInput'
import {clearThumbnailCache} from '#/features/composer/compat-ui/videos/VideoTranscodeBackdrop'
import {
  createDraftSaver,
  type DraftSaver,
} from '#/features/composer/drafts/createDraftSaver'
import {type DraftSaveErrorCode} from '#/features/composer/drafts/types'
import {type ComposerOnError} from '#/features/composer/errorReporting'
import {
  type ThreadStore,
  ThreadStoreProvider,
  useThreadState,
} from '#/features/composer/hooks'
import {
  planThread,
  type ThreadPlan,
  type ThreadPlanErrorCode,
} from '#/features/composer/planner'
import {createThreadStore} from '#/features/composer/store'
import {getCaptionsReadiness} from '#/features/composer/store/captions'
import {
  getMediaItems,
  MAX_IMAGES_PER_POST,
} from '#/features/composer/store/media'
import {
  type AddMediaInput,
  type PostMediaItem,
  type RecordAttachment,
  type ThreadPost,
  type ThreadState,
  type ThreadStoreInitialState,
} from '#/features/composer/store/types'
import {
  WritePreconditionError,
  WriteRejectedError,
  writeThreadPlan,
} from '#/features/composer/writer'
import {app, chat} from '#/lexicons'
import * as bsky from '#/types/bsky'

export type CancelRef = {
  onPressCancel: () => void
}

/** One composition: its store, draft saver, and where it came from. */
export type ComposerSession = {
  /** Unique per store; keying the composer by it resets all local UI state. */
  key: string
  store: ThreadStore
  /** Created with the store, before any edit, so it owns a draft's media. */
  saver: DraftSaver
  /** When the open draft was created, for draft metrics. */
  draftCreatedAt?: string
  /**
   * Local media refs of the draft this session was opened from, deleted with
   * the draft once it's published.
   */
  draftLocalRefs?: Set<string>
  /** Whether to open the media picker; only the intent's session does. */
  openGallery?: boolean
  /** Reopen the drafts list after a discard replaced the session. */
  openDraftsList?: boolean
}

type SessionMeta = Omit<ComposerSession, 'key' | 'store' | 'saver'>

/**
 * Owns the session's store lifecycle. The first session is built from the
 * composer intent; drafts and "discard" replace it with a new store, and the
 * replaced store is destroyed. Initial state comes from async adapters, so
 * there is no session on the first render.
 */
export function useComposerSession({opts}: {opts: ComposerOpts}) {
  const appviewClient = useAppviewClient()
  const chatClient = useChatClient()
  const pdsClient = usePdsClient()
  const analytics = useAnalytics()
  const {currentAccount} = useSession()
  const {primaryLanguage} = useLanguagePrefs()
  const {data: preferences} = usePreferencesQuery()
  const [session, setSession] = useState<ComposerSession>()
  const requestRef = useRef(0)

  useCallOnce(() => {
    analytics.metric('composer:open', {
      logContext: opts.logContext ?? 'Other',
      isReply: !!opts.replyTo,
      hasQuote: !!opts.quote || !!opts.quoteUri,
      hasDraft: false,
    })
  })()

  const onError: ComposerOnError = event => {
    if (event.kind === 'unexpected') {
      logger.error('composer: unexpected failure', {
        source: event.source,
        code: event.code,
      })
    } else if (event.kind === 'operational') {
      logger.warn('composer: operation failed', {
        source: event.source,
        code: event.code,
      })
    }
  }

  function createSession(
    initialState: ThreadStoreInitialState,
    meta: SessionMeta = {},
  ): ComposerSession {
    const options = {
      resolvers: {appviewClient, chatClient},
      pdsClient,
      pdsUrl: currentAccount!.pdsUrl ?? currentAccount!.service,
      analytics,
      defaultLanguages: [primaryLanguage],
      onError,
    }
    let store: ThreadStore
    try {
      store = createThreadStore({...options, initialState})
    } catch {
      /* Startup failures are already reported; start over empty. */
      store = createThreadStore(options)
      meta = {}
    }
    const saver = createDraftSaver({
      store,
      client: appviewClient,
      defaultLanguages: [primaryLanguage],
    })
    return {key: nanoid(), store, saver, ...meta}
  }

  /** Builds and installs a new session, unless a newer request superseded it. */
  async function replaceSession(
    build: () => Promise<ThreadStoreInitialState> | ThreadStoreInitialState,
    meta?: SessionMeta,
  ) {
    const token = ++requestRef.current
    const initialState = await build()
    if (token !== requestRef.current) return
    setSession(createSession(initialState, meta))
  }

  /*
   * The first session is built synchronously in a layout effect, so the
   * composer renders before the first paint instead of flashing empty. Keeping
   * store creation out of render avoids leaking stores on discarded renders.
   */
  useLayoutEffect(() => {
    ++requestRef.current
    setSession(
      createSession(initialStateFromOpts(opts), {
        openGallery: opts.openGallery,
      }),
    )
    return () => {
      requestRef.current += 1
    }
    // Sessions are built once per mount; later intents never replace them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function initialStateFromOpts(
    composerOpts: ComposerOpts,
  ): ThreadStoreInitialState {
    const postInteractionSettings = preferences?.postInteractionSettings
    try {
      return composerOptsToInitialStateSync({
        composerOpts,
        postInteractionSettings,
        onError,
      })
    } catch {
      /*
       * The intent's media can't be represented (images plus a video, or too
       * many images). Keep everything else.
       */
      try {
        return composerOptsToInitialStateSync({
          composerOpts: {
            ...composerOpts,
            imageUris: undefined,
            videoUri: undefined,
          },
          postInteractionSettings,
        })
      } catch {
        return {}
      }
    }
  }

  /* Destroy replaced stores, and the final store on unmount. */
  const store = session?.store
  useEffect(() => () => store?.destroy(), [store])

  return {session, replaceSession}
}

export type ComposerController = ReturnType<typeof useComposerController>

const ComposerContext = createContext<ComposerController | null>(null)

/**
 * Owns the session and provides its store and controller to the shell's UI.
 * The first session is built before the first paint.
 */
export function ComposerRoot({
  opts,
  cancelRef,
  children,
}: {
  opts: ComposerOpts
  cancelRef?: React.RefObject<CancelRef | null>
  children: React.ReactNode
}) {
  const {session, replaceSession} = useComposerSession({opts})
  if (!session) return null
  return (
    <ThreadStoreProvider store={session.store}>
      {/* Keyed so a replaced session starts with fresh UI state. */}
      <ControllerProvider
        key={session.key}
        session={session}
        opts={opts}
        replaceSession={replaceSession}
        cancelRef={cancelRef}>
        {children}
      </ControllerProvider>
    </ThreadStoreProvider>
  )
}

function ControllerProvider({
  children,
  ...props
}: Parameters<typeof useComposerController>[0] & {
  children: React.ReactNode
}) {
  const value = useComposerController(props)
  return <ComposerContext value={value}>{children}</ComposerContext>
}

export function useComposerCancelRef() {
  return useRef<CancelRef>(null)
}

export function useComposer(): ComposerController {
  const ctx = useContext(ComposerContext)
  if (!ctx)
    throw new Error('useComposer must be used inside a ComposerProvider')
  return ctx
}

/**
 * Everything the composer does outside the store: active post, focus,
 * publishing, drafts, languages, and closing. Mount it keyed by the session,
 * inside its `ThreadStoreProvider`.
 */
export function useComposerController({
  session,
  opts,
  replaceSession,
  cancelRef,
}: {
  session: ComposerSession
  opts: ComposerOpts
  replaceSession: ReturnType<typeof useComposerSession>['replaceSession']
  cancelRef?: React.RefObject<CancelRef | null>
}) {
  const {store, saver} = session
  const state = useThreadState()
  const {t: l, i18n} = useLingui()
  const ax = useAnalytics()
  const topicsEnabled = ax.features.enabled(ax.features.TopicsEnable)
  const {currentAccount} = useSession()
  const appviewClient = useAppviewClient()
  const pdsClient = usePdsClient()
  const queryClient = useQueryClient()
  const navigation = useNavigation<NavigationProp>()
  const {closeComposer} = useComposerControls()
  const {closeAllDialogs} = useDialogStateControlContext()
  const {data: preferences} = usePreferencesQuery()
  const requireAltTextEnabled = useRequireAltTextEnabled()
  const setLangPrefs = useLanguagePrefsApi()
  const {mutate: cleanupPublishedDraft} = useCleanupPublishedDraftMutation()
  const textInputRef = useRef<PostTextInputRef>(null)
  const discardPromptControl = Prompt.usePromptControl()
  const emptyPostsPromptControl = Prompt.usePromptControl()

  const postIds = Object.keys(state.posts)
  const posts = postIds.map(id => state.posts[id])

  /*
   * The store has no notion of focus, so the active post lives here. A
   * removed active post falls back to the first one.
   */
  const [activePostIdState, setActivePostId] = useState(postIds[0])
  const activePostId =
    activePostIdState in state.posts ? activePostIdState : postIds[0]
  const activePostIndex = postIds.indexOf(activePostId)
  const activePost = state.posts[activePostId]
  const nextPost: ThreadPost | undefined = posts[activePostIndex + 1]

  /* Focus the active post after it changes through add or remove. */
  const needsFocusRef = useRef(false)
  useEffect(() => {
    if (!needsFocusRef.current) return
    needsFocusRef.current = false
    // On Android, this risks getting the cursor stuck behind the keyboard.
    if (!IS_ANDROID) textInputRef.current?.focus()
  }, [activePostId])

  /* Consumed when the picker auto-opens, so a remounted toolbar doesn't reopen it. */
  const [openGallery, setOpenGallery] = useState(!!session.openGallery)
  const [openDraftsList, setOpenDraftsList] = useState(!!session.openDraftsList)

  const [isPublishing, setIsPublishing] = useState(false)
  const [publishingStage, setPublishingStage] = useState('')
  const [publishQueued, setPublishQueued] = useState(false)
  const [isSavingDraft, setIsSavingDraft] = useState(false)
  const [error, setError] = useState('')
  /**
   * A write whose outcome is unknown. Publishing again without edits resends
   * this exact plan, so a committed write is never duplicated under new keys.
   */
  const uncertainRef = useRef<{plan: ThreadPlan; snapshot: ThreadState}>(
    undefined,
  )

  /*
   * Languages apply to the whole thread, as in the legacy composer. The
   * store keeps them per post, so selections are written to every post and
   * copied onto new ones.
   */
  const currentLanguages = activePost.langs
  const [replyToLanguages, setReplyToLanguages] = useState<string[]>(
    opts.replyTo?.langs || [],
  )
  const setThreadLanguages = (langs: string[]) => {
    for (const id of Object.keys(store.getState().posts)) {
      store.actions.setPostLanguages(id, langs)
    }
  }
  const onSelectLanguage = (language: string) => {
    setThreadLanguages(toPostLanguages(language))
    setReplyToLanguages([])
  }
  const onAcceptSuggestedLanguage = (language: string | null) => {
    if (language) setThreadLanguages(toPostLanguages(language))
  }
  /**
   * Timestamp (ms) of the last honored nudge from language detection, rate
   * limited so the pulse animation doesn't fire back to back.
   */
  const [languageNudgeAt, setLanguageNudgeAt] = useState(0)
  const onLanguageNudge = () => {
    const now = Date.now()
    setLanguageNudgeAt(prev => (now - prev > 10_000 ? now : prev))
  }

  const hasInitialRecord = !!(opts.quote || opts.quoteUri)
  const lengths = posts.map(post => getPostLengths(post.text))
  const allPostsWithinDraftLimit = lengths.every(
    length => length.graphemeLength <= MAX_DRAFT_GRAPHEME_LENGTH,
  )
  const isEmpty = posts.length === 1 && isPostEmpty(posts[0])
  const missingAltError = requireAltTextEnabled
    ? getMissingAltError({posts, i18n})
    : undefined
  const hasUnavailableChatInvite = posts.some(post => {
    const media = post.attachments.media
    return (
      media?.state === 'resolved' &&
      media.kind === 'chat-invite' &&
      !bsky.isType(chat.bsky.group.defs.joinLinkPreviewView, media.view)
    )
  })
  const canPost =
    !missingAltError &&
    !hasUnavailableChatInvite &&
    posts.some(post => !isPostEmpty(post)) &&
    posts.every(
      (post, i) =>
        isPostEmpty(post) ||
        (lengths[i].shortenedGraphemeLength <= MAX_GRAPHEME_LENGTH &&
          !hasFailure(post)),
    )

  function onClose() {
    // HACKFIX: Android keyboard doesn't consistently dismiss IME
    if (IS_ANDROID) Keyboard.dismiss()
    closeComposer()
    clearThumbnailCache(queryClient)
    revokeAllMediaUrls()
  }

  function onPressCancel() {
    if (isPublishing || isSavingDraft) return
    if (textInputRef.current?.maybeClosePopup()) return
    /* Don't publish behind the discard prompt once uploads finish. */
    setPublishQueued(false)
    const hasContent = posts.some(
      (post, i) =>
        lengths[i].shortenedGraphemeLength > 0 ||
        !!post.attachments.media ||
        !!post.pendingLinkUri ||
        (!!post.attachments.record && !(i === 0 && hasInitialRecord)),
    )
    if (hasContent && (!state.draftId || state.isDirty)) {
      closeAllDialogs()
      Keyboard.dismiss()
      discardPromptControl.open()
    } else {
      onClose()
    }
  }
  useImperativeHandle(cancelRef, () => ({onPressCancel}))

  function onDiscard() {
    ax.metric('draft:discard', {
      logContext: 'ComposerClose',
      hadContent: posts.some(post => !isPostEmpty(post)),
      textLength: posts[0].text.length,
    })
    onClose()
  }

  // Posts

  function addPost() {
    const added = store.actions.addPost('after', activePostId)
    if (!added) return
    store.actions.setPostLanguages(added.addedPostId, currentLanguages)
    needsFocusRef.current = true
    setActivePostId(added.addedPostId)
  }

  function removePost(postId: string) {
    const index = postIds.indexOf(postId)
    store.actions.removePost(postId)
    needsFocusRef.current = true
    setActivePostId(postIds[Math.max(0, index - 1)])
  }

  /**
   * Adds picked or pasted media. Media wins over a link card, as in the
   * legacy composer, so a card or unresolved link is dropped first.
   */
  function addMedia(postId: string, inputs: AddMediaInput[]) {
    const post = store.getState().posts[postId]
    if (!post || inputs.length === 0) return
    if (isLinkInMediaSlot(post)) store.actions.removeMediaAttachment(postId)
    const result = store.actions.addMedia(postId, inputs)
    const added = result?.addedMediaIds.length ?? 0
    if (inputs[0].kind !== 'image' || added === inputs.length) return
    Toast.show(
      added === 0
        ? l({
            message: `You can only add up to ${plural(MAX_IMAGES_PER_POST, {
              other: '# images',
            })} per post`,
            comment:
              'Toast shown when the user tries to add more images but the post gallery is already at the cap',
          })
        : l({
            message: `Only ${added} of ${inputs.length} ${plural(inputs.length, {one: 'image', other: 'images'})} added; limit is ${MAX_IMAGES_PER_POST}`,
            comment:
              'Toast shown when adding images would exceed the post gallery cap; only the first N are kept',
          }),
      {type: 'warning'},
    )
  }

  function onPhotoPasted(postId: string, uri: string) {
    const input = pastedMediaToInput({source: uri})
    if (input) addMedia(postId, [input])
  }

  // Publishing

  async function publish({
    skipEmptyPostsConfirmed = false,
  }: {skipEmptyPostsConfirmed?: boolean} = {}) {
    if (isPublishing || isSavingDraft || !canPost) return
    const snapshot = store.getState()
    if (hasPendingWork(snapshot)) {
      setPublishQueued(true)
      return
    }

    setError('')
    setIsPublishing(true)
    setPublishingStage(l`Processing...`)

    let plan =
      uncertainRef.current?.snapshot === snapshot
        ? uncertainRef.current.plan
        : undefined
    if (!plan) {
      /*
       * Uploads usually finish before Post is pressed, so hold the progress
       * state briefly to keep it from flashing.
       */
      const planned = await wait(
        500,
        planThread({
          snapshot,
          dependencies: {
            did: currentAccount!.did,
            appviewClient,
            uploadBlob: async ({path, mime}) =>
              (await uploadBlob(pdsClient, path, mime)).blob,
          },
          preflight: {
            requireAltText: !!requireAltTextEnabled,
            skipEmptyPostsConfirmed,
            includeTopics: topicsEnabled,
          },
          onError: store.reportError,
        }),
      )
      /* Plan again if the composition was edited while this one ran. */
      if (store.getState() !== snapshot) {
        setIsPublishing(false)
        return publish({skipEmptyPostsConfirmed})
      }
      if (!planned.ok) {
        setIsPublishing(false)
        if (planned.error.code === 'empty-post-requires-confirmation') {
          emptyPostsPromptControl.open()
        } else {
          setError(getPlanErrorMessage({code: planned.error.code, i18n}))
        }
        return
      }
      plan = planned
    }

    setPublishingStage(l`Posting...`)
    try {
      await writeThreadPlan({plan, pdsClient, onError: store.reportError})
    } catch (cause) {
      setIsPublishing(false)
      if (
        cause instanceof WriteRejectedError ||
        cause instanceof WritePreconditionError
      ) {
        /* Nothing was written, so a new plan is safe. */
        uncertainRef.current = undefined
        setError(cleanError(cause.message))
        return
      }
      store.reportPublishUncertain({plan, cause})
      uncertainRef.current = {plan, snapshot}
      setError(
        l`We couldn’t confirm whether your post was published. Check your profile before trying again.`,
      )
      return
    }
    uncertainRef.current = undefined
    store.reportPublished({plan})
    await onPublished({plan, snapshot})
  }

  async function onPublished({
    plan,
    snapshot,
  }: {
    plan: ThreadPlan
    snapshot: ThreadState
  }) {
    const replyTo = opts.replyTo
    const postUri = plan.posts[0]?.uri
    const publishedPosts = plan.posts.map(p => snapshot.posts[p.postId])

    /*
     * Wait for the app view to have the post(s). If this fails it's fine:
     * the post was published.
     */
    let postSuccessData: OnPostSuccessData
    try {
      if (postUri) {
        const thread = await retry(
          5,
          _e => true,
          async () => {
            const res = await appviewClient.call(
              app.bsky.unspecced.getPostThreadV2,
              {
                anchor: postUri as AtUriString,
                above: false,
                below: plan.posts.length - 1,
                branchingFactor: 1,
              },
            )
            if (res.thread.length !== plan.posts.length) {
              throw new Error(`composer: app view is not ready`)
            }
            if (
              !res.thread.every(p =>
                bsky.isType(app.bsky.unspecced.defs.threadItemPost, p.value),
              )
            ) {
              throw new Error(`composer: app view returned non-post items`)
            }
            return res.thread
          },
          1e3,
        )
        postSuccessData = {replyToUri: replyTo?.uri, posts: thread}
      }
    } catch (waitErr) {
      logger.info(`composer: waiting for app view failed`, {
        safeMessage: waitErr,
      })
    }

    publishedPosts.forEach((post, index) => {
      const media = post.attachments.media
      const record = post.attachments.record
      ax.metric('post:create', {
        imageCount:
          media?.state === 'resolved' && media.kind === 'images'
            ? media.items.length
            : 0,
        isReply: index > 0 || !!replyTo,
        isPartOfThread: publishedPosts.length > 1,
        hasLink:
          (media?.state === 'resolved' &&
            (media.kind === 'external' || media.kind === 'chat-invite')) ||
          (!!record && !isQuoteRecord(record)),
        hasQuote: isQuoteRecord(record),
        langs: fromPostLanguages(post.langs),
        logContext: 'Composer',
      })
      if (
        media?.state === 'resolved' &&
        media.kind === 'chat-invite' &&
        bsky.isType(chat.bsky.group.defs.joinLinkPreviewView, media.view)
      ) {
        ax.metric('groupchat:inviteLink:shared', {
          convoId: media.view.convoId,
          method: 'post',
        })
      }
    })
    if (publishedPosts.length > 1) {
      ax.metric('thread:create', {
        postCount: publishedPosts.length,
        isReply: !!replyTo,
      })
    }
    if (!replyTo) emitPostCreated()

    if (snapshot.draftId) {
      if (session.draftCreatedAt) {
        ax.metric('draft:post', {
          draftAgeMs: Date.now() - new Date(session.draftCreatedAt).getTime(),
          wasEdited: snapshot.isDirty,
        })
      }
      cleanupPublishedDraft({
        draftId: snapshot.draftId,
        originalLocalRefs: new Set([
          ...(session.draftLocalRefs ?? []),
          ...getLocalRefs(snapshot),
        ]),
      })
    }
    setLangPrefs.savePostLanguageToHistory(fromPostLanguages(currentLanguages))

    const initQuote = opts.quote
    if (initQuote) {
      // Wait for the quote count to update before `onPost` refetches data.
      void whenAppViewReady(appviewClient, initQuote.uri, res => {
        const anchor = res?.thread.at(0)
        if (
          bsky.isType(app.bsky.unspecced.defs.threadItemPost, anchor?.value) &&
          anchor.value.post.quoteCount !== initQuote.quoteCount
        ) {
          opts.onPost?.(postUri)
          opts.onPostSuccess?.(postSuccessData)
          return true
        }
        return false
      })
    } else {
      opts.onPost?.(postUri)
      opts.onPostSuccess?.(postSuccessData)
    }
    onClose()
    setTimeout(() => {
      Toast.show(
        <Toast.Outer>
          <Toast.Icon />
          <Toast.Text>
            {publishedPosts.length > 1
              ? l`Your posts were sent`
              : replyTo
                ? l`Your reply was sent`
                : l`Your post was sent`}
          </Toast.Text>
          {postUri && (
            <Toast.Action
              label={l`View post`}
              onPress={() => {
                const {host: did, rkey} = new AtUri(postUri)
                const handle = currentAccount?.handle
                const name = handle && !isInvalidHandle(handle) ? handle : did
                navigation.navigate('PostThread', {name, rkey})
              }}>
              <Trans context="Action to view the post the user just created">
                View
              </Trans>
            </Toast.Action>
          )}
        </Toast.Outer>,
        {type: 'success'},
      )
    }, 500)
  }

  /*
   * A publish waiting on uploads or link resolution goes out once they
   * settle, and is dropped if any of them fails.
   */
  useEffect(() => {
    if (!publishQueued) return
    if (posts.some(post => !isPostEmpty(post) && hasFailure(post))) {
      setPublishQueued(false)
    } else if (!hasPendingWork(state)) {
      setPublishQueued(false)
      void publish()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [publishQueued, state])

  // Drafts

  function getDraftSaveError(code: DraftSaveErrorCode) {
    switch (code) {
      case 'draft-limit-reached':
        return l`You've reached the maximum number of drafts`
      case 'text-too-long':
        return l`One or more posts are too long to save as a draft. ${plural(MAX_DRAFT_GRAPHEME_LENGTH, {one: 'The maximum number of characters is # character.', other: 'The maximum number of characters is # characters.'})}`
      default:
        return l`Failed to save draft`
    }
  }

  /** Saves without closing, for the drafts button. */
  async function saveCurrentDraft(): Promise<{success: boolean}> {
    setError('')
    setIsSavingDraft(true)
    const result = await saver.save()
    setIsSavingDraft(false)
    if (!result.ok) {
      if (
        result.error.code !== 'text-too-long' &&
        result.error.code !== 'draft-limit-reached'
      ) {
        logger.error('Failed to save draft', {safeMessage: result.error.code})
      }
      setError(getDraftSaveError(result.error.code))
      return {success: false}
    }
    return {success: true}
  }

  /* Like the existing composer, only this path reports `draft:save`. */
  async function saveDraftAndClose() {
    const snapshot = store.getState()
    const isNewDraft = !snapshot.draftId
    const {success} = await saveCurrentDraft()
    if (!success) return
    const saved = Object.values(snapshot.posts)
    const media = saved.map(post => post.attachments.media)
    const records = saved.map(post => post.attachments.record)
    ax.metric('draft:save', {
      isNewDraft,
      hasText: saved.some(p => p.text.trim().length > 0),
      hasImages: media.some(
        m => m?.state === 'resolved' && m.kind === 'images',
      ),
      hasVideo: media.some(m => m?.state === 'resolved' && m.kind === 'video'),
      hasGif: media.some(m => m?.state === 'resolved' && m.kind === 'gif'),
      hasQuote: records.some(isQuoteRecord),
      hasLink:
        media.some(
          m =>
            !!m &&
            (m.state !== 'resolved' ||
              m.kind === 'external' ||
              m.kind === 'chat-invite'),
        ) || records.some(r => !!r && !isQuoteRecord(r)),
      postCount: saved.length,
      textLength: saved[0].text.length,
    })
    onClose()
  }

  async function selectDraft(summary: DraftSummary) {
    const draftPosts = summary.posts
    ax.metric('draft:load', {
      draftAgeMs: Date.now() - new Date(summary.createdAt).getTime(),
      hasText: draftPosts.some(p => p.text.trim().length > 0),
      hasImages: draftPosts.some(p => p.images && p.images.length > 0),
      hasVideo: draftPosts.some(p => !!p.video),
      hasGif: draftPosts.some(p => !!p.gif),
      postCount: draftPosts.length,
    })
    try {
      await replaceSession(
        async () => {
          const {loadedMedia} = await loadDraftMedia(summary.draft)
          return draftToInitialState({
            draftId: summary.id,
            draft: summary.draft,
            loadedMedia,
            onError: store.reportError,
          })
        },
        {
          draftCreatedAt: summary.createdAt,
          draftLocalRefs: extractLocalRefs(summary.draft),
        },
      )
    } catch {
      setError(l`Failed to load draft`)
    }
  }

  function clearComposer({openDraftsList}: {openDraftsList?: boolean} = {}) {
    const settings = preferences?.postInteractionSettings
    void replaceSession(
      () => ({
        threadgateAllowRules: settings?.threadgateAllowRules,
        postgateEmbeddingRules: settings?.postgateEmbeddingRules ?? [],
      }),
      {openDraftsList},
    )
  }

  return {
    store,
    state,
    postIds,
    activePostId,
    activePost,
    activePostIndex,
    setActivePostId,
    textInputRef,
    replyTo: opts.replyTo,
    openGallery,
    consumeOpenGallery: () => setOpenGallery(false),
    openDraftsList,
    consumeOpenDraftsList: () => setOpenDraftsList(false),
    topicsEnabled,
    hasInitialRecord,
    lengths,
    isEmpty,
    showAddButton:
      !isPostEmpty(activePost) && (!nextPost || !isPostEmpty(nextPost)),
    canPost,
    missingAltError,
    allPostsWithinDraftLimit,
    isPublishing,
    publishingStage: publishQueued ? l`Uploading...` : publishingStage,
    publishQueued,
    isSavingDraft,
    error,
    setError,
    currentLanguages,
    replyToLanguages,
    onSelectLanguage,
    onAcceptSuggestedLanguage,
    languageNudgeAt,
    onLanguageNudge,
    discardPromptControl,
    emptyPostsPromptControl,
    addPost,
    removePost,
    addMedia,
    onPhotoPasted,
    publish,
    onPressCancel,
    onDiscard,
    saveCurrentDraft,
    saveDraftAndClose,
    selectDraft,
    clearComposer,
  }
}

/** Post length before and after link shortening, as the legacy reducer kept. */
function getPostLengths(text: string) {
  const rt = new RichText({text})
  rt.detectFacetsWithoutResolution()
  return {
    graphemeLength: rt.graphemeLength,
    shortenedGraphemeLength: shortenLinks(rt).graphemeLength,
  }
}

/** Matches the planner: a topic alone is not content. */
export function isPostEmpty(post: ThreadPost) {
  return (
    post.text.trim().length === 0 &&
    !post.attachments.record &&
    !post.attachments.media &&
    !post.pendingLinkUri &&
    post.tags.length === 0
  )
}

/** A link card, or a link still resolving or failed, in the media slot. */
export function isLinkInMediaSlot(post: ThreadPost) {
  const media = post.attachments.media
  return (
    !!media &&
    (media.state !== 'resolved' ||
      media.kind === 'external' ||
      media.kind === 'chat-invite')
  )
}

/** Uploads or link resolutions that a publish would have to wait for. */
function hasPendingWork(state: ThreadState) {
  return Object.values(state.posts).some(post => {
    if (isPostEmpty(post)) return false
    if (post.pendingLinkUri) return true
    if (post.attachments.record?.state === 'pending') return true
    if (post.attachments.media?.state === 'pending') return true
    return getMediaItems({media: post.attachments.media}).some(
      item =>
        (item.kind !== 'gif' &&
          (item.upload.state === 'pending' ||
            item.upload.state === 'uploading')) ||
        (item.kind === 'video' &&
          getCaptionsReadiness({item}).state === 'not-ready'),
    )
  })
}

/** A failed upload or link that has to be retried or removed first. */
function hasFailure(post: ThreadPost) {
  if (post.attachments.record?.state === 'failed') return true
  if (post.attachments.media?.state === 'failed') return true
  return getMediaItems({media: post.attachments.media}).some(
    item =>
      (item.kind !== 'gif' && item.upload.state === 'failed') ||
      (item.kind === 'video' &&
        getCaptionsReadiness({item}).state === 'failed'),
  )
}

/** Media items whose upload failed, in thread order, for the error banner. */
export function getFailedMedia(
  state: ThreadState,
): {postId: string; item: Exclude<PostMediaItem, {kind: 'gif'}>}[] {
  const failed: {
    postId: string
    item: Exclude<PostMediaItem, {kind: 'gif'}>
  }[] = []
  for (const [postId, post] of Object.entries(state.posts)) {
    for (const item of getMediaItems({media: post.attachments.media})) {
      if (item.kind === 'gif') continue
      if (
        item.upload.state === 'failed' ||
        (item.kind === 'video' &&
          getCaptionsReadiness({item}).state === 'failed')
      ) {
        failed.push({postId, item})
      }
    }
  }
  return failed
}

function getMissingAltError({posts, i18n}: {posts: ThreadPost[]; i18n: I18n}) {
  for (const post of posts) {
    const media = post.attachments.media
    if (media?.state !== 'resolved') continue
    if (media.kind === 'images' && media.items.some(img => !img.altText)) {
      return i18n._(msg`One or more images is missing alt text.`)
    }
    if (media.kind === 'gif' && !media.item.altText) {
      return i18n._(msg`One or more GIFs is missing alt text.`)
    }
    if (
      media.kind === 'video' &&
      media.item.upload.state !== 'failed' &&
      !media.item.altText
    ) {
      return i18n._(msg`One or more videos is missing alt text.`)
    }
  }
}

/** Every stored draft copy the composition refers to. */
function getLocalRefs(state: ThreadState) {
  const refs: string[] = []
  for (const post of Object.values(state.posts)) {
    for (const item of getMediaItems({media: post.attachments.media})) {
      if (item.kind === 'gif') continue
      if (item.localRefPath) refs.push(item.localRefPath)
      if (item.kind === 'image' && item.original?.localRefPath) {
        refs.push(item.original.localRefPath)
      }
    }
  }
  return refs
}

/**
 * Whether a record attachment is a quote. Like the existing composer, only
 * posts are quotes; feeds, lists, and starter packs count as links.
 */
function isQuoteRecord(record: RecordAttachment | undefined) {
  if (!record) return false
  return record.state === 'resolved'
    ? record.kind === 'post'
    : isBskyPostUrl(record.uri)
}

/** Planner failures the user can see; `canPost` already rules out the rest. */
function getPlanErrorMessage({
  code,
  i18n,
}: {
  code: ThreadPlanErrorCode
  i18n: I18n
}) {
  switch (code) {
    case 'missing-alt-text':
      return i18n._(msg`One or more images is missing alt text.`)
    case 'attachment-not-ready':
      return i18n._(
        msg`Your attachments are still processing. Please try again in a moment.`,
      )
    case 'media-failed':
      return i18n._(
        msg`An attachment failed to upload. Retry or remove it, then try again.`,
      )
    case 'reply-not-found':
      return i18n._(
        msg`We're sorry! The post you are replying to has been deleted.`,
      )
    case 'text-too-long':
      return i18n._(msg`One or more posts are too long.`)
    case 'thumbnail-upload-failed':
    case 'reply-resolution-failed':
    case 'rich-text-resolution-failed':
      return i18n._(
        msg`Something went wrong. Please check your internet connection and try again.`,
      )
    default:
      return i18n._(msg`Something went wrong. Please try again.`)
  }
}

async function whenAppViewReady(
  client: ReturnType<typeof useAppviewClient>,
  uri: string,
  fn: (
    res: app.bsky.unspecced.getPostThreadV2.$OutputBody | undefined,
    err: unknown,
  ) => boolean,
) {
  await until(
    5, // 5 tries
    1e3, // 1s delay between tries
    fn,
    () =>
      client.call(app.bsky.unspecced.getPostThreadV2, {
        anchor: uri as AtUriString,
        above: false,
        below: 0,
        branchingFactor: 0,
      }),
  )
}
