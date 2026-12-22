import {
  type $Typed,
  type Client,
  XrpcFetchError,
  XrpcResponseError,
} from '@atproto/lex'
import {type DidString, toDatetimeString} from '@atproto/syntax'
import {EventEmitter} from 'eventemitter3'
import {nanoid} from 'nanoid/non-secure'

import {networkRetry} from '#/lib/async/retry'
import {EMOJI_REACTION_LIMIT} from '#/lib/constants'
import {
  isErrorMaybeAppPasswordPermissions,
  isNetworkError,
} from '#/lib/strings/errors'
import {Logger} from '#/logger'
import {
  isProfileShadowApplied,
  listenProfileShadowUpdate,
  mergeShadow,
  type ProfileShadow,
} from '#/state/cache/profile-shadow'
import {
  ACTIVE_POLL_INTERVAL,
  BACKGROUND_POLL_INTERVAL,
  HISTORY_PAGE_SIZE,
  NETWORK_FAILURE_STATUSES,
} from '#/state/messages/convo/const'
import {
  type ConvoDispatch,
  ConvoDispatchEvent,
  type ConvoError,
  ConvoErrorCode,
  type ConvoEvent,
  type ConvoItem,
  ConvoItemError,
  type ConvoParams,
  type ConvoState,
  ConvoStatus,
} from '#/state/messages/convo/types'
import {type MessagesEventBus} from '#/state/messages/events/agent'
import {type MessagesEventBusError} from '#/state/messages/events/types'
import {
  type ConvoWithDetails,
  type GroupConvoMember,
  parseConvoView,
} from '#/components/dms/util'
import {type app, chat} from '#/lexicons'
import * as bsky from '#/types/bsky'

const logger = Logger.create(Logger.Context.ConversationAgent)

export function isConvoItemMessage(
  item: ConvoItem,
): item is ConvoItem & {type: 'message'} {
  if (!item) return false
  return (
    item.type === 'message' ||
    item.type === 'deleted-message' ||
    item.type === 'pending-message'
  )
}

function toSystemMessageView(
  ev: chat.bsky.convo.getLog.$OutputBody['logs'][number],
): chat.bsky.convo.defs.SystemMessageView | null {
  const isSystem =
    bsky.isType(chat.bsky.convo.defs.logAddMember, ev) ||
    bsky.isType(chat.bsky.convo.defs.logRemoveMember, ev) ||
    bsky.isType(chat.bsky.convo.defs.logMemberJoin, ev) ||
    bsky.isType(chat.bsky.convo.defs.logMemberLeave, ev) ||
    bsky.isType(chat.bsky.convo.defs.logLockConvo, ev) ||
    bsky.isType(chat.bsky.convo.defs.logUnlockConvo, ev) ||
    bsky.isType(chat.bsky.convo.defs.logLockConvoPermanently, ev) ||
    bsky.isType(chat.bsky.convo.defs.logEditGroup, ev) ||
    bsky.isType(chat.bsky.convo.defs.logCreateJoinLink, ev) ||
    bsky.isType(chat.bsky.convo.defs.logEditJoinLink, ev) ||
    bsky.isType(chat.bsky.convo.defs.logEnableJoinLink, ev) ||
    bsky.isType(chat.bsky.convo.defs.logDisableJoinLink, ev)
  if (!isSystem) return null
  return ev.message
}

/**
 * Derive a deleted-message tombstone from a (now-deleted) message, preserving
 * the fields the deleted view carries so a reply can render it as deleted.
 */
function toDeletedMessageView(
  m: chat.bsky.convo.defs.MessageView,
): $Typed<chat.bsky.convo.defs.DeletedMessageView> {
  return {
    $type: 'chat.bsky.convo.defs#deletedMessageView',
    id: m.id,
    rev: m.rev,
    sender: m.sender,
    sentAt: m.sentAt,
  }
}

type PendingReaction = {
  emoji: string
  reaction: chat.bsky.convo.defs.ReactionView | undefined
  request: Promise<void>
}

export class Convo {
  private id: string

  private chatClient: Client
  private events: MessagesEventBus
  private senderUserDid: DidString

  private status: ConvoStatus = ConvoStatus.Uninitialized
  private error: ConvoError | undefined
  private oldestRev: string | undefined | null = undefined
  private isFetchingHistory = false
  private latestRev: string | undefined = undefined

  private pastMessages: Map<
    string,
    | chat.bsky.convo.defs.MessageView
    | chat.bsky.convo.defs.DeletedMessageView
    | chat.bsky.convo.defs.SystemMessageView
  > = new Map()
  private newMessages: Map<
    string,
    | chat.bsky.convo.defs.MessageView
    | chat.bsky.convo.defs.DeletedMessageView
    | chat.bsky.convo.defs.SystemMessageView
  > = new Map()
  private pendingMessages: Map<
    string,
    {
      id: string
      message: chat.bsky.convo.defs.MessageInput
      optimisticEmbedView?:
        | $Typed<app.bsky.embed.record.View>
        | $Typed<chat.bsky.embed.joinLink.View>
      optimisticReplyTo?: $Typed<chat.bsky.convo.defs.MessageView>
    }
  > = new Map()
  private pendingReactions = new Map<string, PendingReaction[]>()
  private deletedMessages: Set<string> = new Set()
  private relatedProfiles: Map<string, chat.bsky.actor.defs.ProfileViewBasic> =
    new Map()
  /**
   * Accumulated profile shadow state, keyed by did. The profiles this agent
   * holds come from direct service fetches, so they are invisible to the
   * shadow cache's react-query scan. We keep our own overlay and re-apply it
   * whenever server data overwrites `relatedProfiles` or `convo.members`,
   * otherwise refreshes would revert optimistic state (e.g. a block) until
   * the server catches up.
   */
  private profileShadows: Map<string, Partial<ProfileShadow>> = new Map()

  private isProcessingPendingMessages = false

  /**
   * Set when the event bus skipped part of the log, until the newest page of
   * messages has been fetched to replace what we had.
   */
  private needsResync = false
  private isResyncing = false
  /**
   * The reactions and deletions the log reported while a resync was fetching,
   * by message id, with `null` for a deletion. The page it fetched may predate
   * them, and the log won't send them again, so they're applied on top of it.
   */
  private updatesDuringResync:
    Map<string, chat.bsky.convo.defs.MessageView | null> | undefined
  private updatesDuringHistory:
    Map<string, chat.bsky.convo.defs.MessageView | null> | undefined
  /**
   * Bumped whenever the loaded messages are replaced, so a history fetch that
   * started before then can tell its page no longer lines up.
   */
  private historyGeneration = 0

  /**
   * Call when replacing the loaded messages. A history fetch still in flight
   * will drop its page, and no longer blocks a fresh fetch.
   */
  private startNewHistoryGeneration() {
    this.historyGeneration++
    this.isFetchingHistory = false
    this.updatesDuringHistory = undefined
  }

  private emitter = new EventEmitter<{event: [ConvoEvent]}>()

  convoId: string
  convo: ConvoWithDetails | undefined
  sender: chat.bsky.actor.defs.ProfileViewBasic | undefined
  recipients: chat.bsky.actor.defs.ProfileViewBasic[] | undefined
  snapshot: ConvoState | undefined

  constructor(params: ConvoParams) {
    this.id = nanoid(3)
    this.convoId = params.convoId
    this.chatClient = params.chatClient
    this.events = params.events
    this.senderUserDid = params.chatClient.assertDid

    if (params.placeholderData) {
      this.setupPlaceholderData(params.placeholderData)
    }

    this.setConvo = this.setConvo.bind(this)
    this.subscribe = this.subscribe.bind(this)
    this.getSnapshot = this.getSnapshot.bind(this)
    this.sendMessage = this.sendMessage.bind(this)
    this.deleteMessage = this.deleteMessage.bind(this)
    this.fetchMessageHistory = this.fetchMessageHistory.bind(this)
    this.ingestFirehose = this.ingestFirehose.bind(this)
    this.onFirehoseConnect = this.onFirehoseConnect.bind(this)
    this.onFirehoseError = this.onFirehoseError.bind(this)
    this.markConvoAccepted = this.markConvoAccepted.bind(this)
    this.addReaction = this.addReaction.bind(this)
    this.removeReaction = this.removeReaction.bind(this)
    this.updateGroupName = this.updateGroupName.bind(this)
    this.updateGroupMembers = this.updateGroupMembers.bind(this)
    this.updateJoinLink = this.updateJoinLink.bind(this)
    this.updateLockStatus = this.updateLockStatus.bind(this)
  }

  private commit() {
    this.snapshot = undefined
    this.subscribers.forEach(subscriber => subscriber())
  }

  /**
   * Point the convo at a new chat client, for when the session bundle is
   * replaced underneath it. Conversation state is unaffected: the same account
   * is being served over a fresh session.
   */
  updateClient(chatClient: Client) {
    this.chatClient = chatClient
  }

  private subscribers: (() => void)[] = []

  subscribe(subscriber: () => void) {
    if (this.subscribers.length === 0) {
      this.cleanupProfileShadowListener = listenProfileShadowUpdate(
        ({did, shadow}) => {
          this.mergeProfileShadow(did, shadow)
        },
      )
      this.init()
    }

    this.subscribers.push(subscriber)

    return () => {
      this.subscribers = this.subscribers.filter(s => s !== subscriber)
      if (this.subscribers.length === 0) {
        this.cleanupProfileShadowListener?.()
        this.cleanupProfileShadowListener = undefined
        this.suspend()
      }
    }
  }

  private cleanupProfileShadowListener: (() => void) | undefined

  getSnapshot(): ConvoState {
    if (!this.snapshot) this.snapshot = this.generateSnapshot()
    // logger.debug('snapshotted', {})
    return this.snapshot
  }

  private generateSnapshot(): ConvoState {
    const shared = {
      isFetchingHistory: this.isFetchingHistory,
      // Explicit null check since the value is initially undefined.
      hasAllHistory: this.oldestRev === null,
    }

    const methods = {
      deleteMessage: this.deleteMessage,
      sendMessage: this.sendMessage,
      fetchMessageHistory: this.fetchMessageHistory,
      markConvoAccepted: this.markConvoAccepted,
      addReaction: this.addReaction,
      removeReaction: this.removeReaction,
    }

    const emptyMethods = {
      deleteMessage: undefined,
      sendMessage: undefined,
      fetchMessageHistory: undefined,
      markConvoAccepted: undefined,
      addReaction: undefined,
      removeReaction: undefined,
    }

    /*
     * Captured as a local so the `if (convo)` narrowing below survives the
     * `this.getItems()` call - TS discards narrowing on mutable `this` members
     * after a method call, but not on a const.
     */
    const convo = this.convo

    /*
     * A lifecycle event (e.g. `Background` or `Suspend`) can move us into an
     * active status before `setup()` has resolved and populated `convo`. The
     * active states declare `convo` as non-optional, so we can't build one
     * without it - fall back to reporting `Initializing` until the convo lands.
     * This keeps the snapshot's type and runtime in agreement, so consumers can
     * trust that an active status always has a `convo`.
     */
    const stillInitializing = (): ConvoState => ({
      status: ConvoStatus.Initializing,
      items: [],
      convo,
      error: undefined,
      ...shared,
      ...emptyMethods,
    })

    switch (this.status) {
      case ConvoStatus.Initializing: {
        return stillInitializing()
      }
      case ConvoStatus.Disabled: {
        if (!convo) return stillInitializing()
        return {
          status: ConvoStatus.Disabled,
          items: this.getItems(),
          convo,
          relatedProfiles: this.relatedProfiles,
          error: undefined,
          ...shared,
          ...methods,
        }
      }
      case ConvoStatus.Suspended: {
        if (!convo) return stillInitializing()
        return {
          status: ConvoStatus.Suspended,
          items: this.getItems(),
          convo,
          relatedProfiles: this.relatedProfiles,
          error: undefined,
          ...shared,
          ...methods,
        }
      }
      case ConvoStatus.Backgrounded: {
        if (!convo) return stillInitializing()
        return {
          status: ConvoStatus.Backgrounded,
          items: this.getItems(),
          convo,
          relatedProfiles: this.relatedProfiles,
          error: undefined,
          ...shared,
          ...methods,
        }
      }
      case ConvoStatus.Ready: {
        if (!convo) return stillInitializing()
        return {
          status: ConvoStatus.Ready,
          items: this.getItems(),
          convo,
          relatedProfiles: this.relatedProfiles,
          error: undefined,
          ...shared,
          ...methods,
        }
      }
      case ConvoStatus.Error: {
        return {
          status: ConvoStatus.Error,
          items: [],
          convo: undefined,
          error: this.error!,
          isFetchingHistory: false,
          hasAllHistory: false,
          ...emptyMethods,
        }
      }
      default: {
        return {
          status: ConvoStatus.Uninitialized,
          items: [],
          convo: this.convo,
          error: undefined,
          isFetchingHistory: false,
          // Explicit null check since the value is initially undefined.
          hasAllHistory: this.oldestRev === null,
          ...emptyMethods,
        }
      }
    }
  }

  dispatch(action: ConvoDispatch) {
    const prevStatus = this.status

    switch (this.status) {
      case ConvoStatus.Uninitialized: {
        switch (action.event) {
          case ConvoDispatchEvent.Init: {
            this.status = ConvoStatus.Initializing
            void this.setup()
            this.setupFirehose()
            this.requestPollInterval(ACTIVE_POLL_INTERVAL)
            break
          }
        }
        break
      }
      case ConvoStatus.Initializing: {
        switch (action.event) {
          case ConvoDispatchEvent.Ready: {
            this.status = ConvoStatus.Ready
            void this.fetchMessageHistory()
            break
          }
          case ConvoDispatchEvent.Background: {
            this.status = ConvoStatus.Backgrounded
            void this.fetchMessageHistory()
            this.requestPollInterval(BACKGROUND_POLL_INTERVAL)
            break
          }
          case ConvoDispatchEvent.Suspend: {
            this.status = ConvoStatus.Suspended
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
          case ConvoDispatchEvent.Error: {
            this.status = ConvoStatus.Error
            this.error = action.payload
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
          case ConvoDispatchEvent.Disable: {
            this.status = ConvoStatus.Disabled
            void this.fetchMessageHistory() // finish init
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
        }
        break
      }
      case ConvoStatus.Ready: {
        switch (action.event) {
          case ConvoDispatchEvent.Resume: {
            void this.refreshConvo()
            this.requestPollInterval(ACTIVE_POLL_INTERVAL)
            break
          }
          case ConvoDispatchEvent.Background: {
            this.status = ConvoStatus.Backgrounded
            this.requestPollInterval(BACKGROUND_POLL_INTERVAL)
            break
          }
          case ConvoDispatchEvent.Suspend: {
            this.status = ConvoStatus.Suspended
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
          case ConvoDispatchEvent.Error: {
            this.status = ConvoStatus.Error
            this.error = action.payload
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
          case ConvoDispatchEvent.Disable: {
            this.status = ConvoStatus.Disabled
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
        }
        break
      }
      case ConvoStatus.Backgrounded: {
        switch (action.event) {
          case ConvoDispatchEvent.Resume: {
            /*
             * No need to start over however long we were away: the event bus
             * replays the log from where it left off, or reports a gap if it
             * can't (see `resync`).
             */
            if (this.convo) {
              this.status = ConvoStatus.Ready
              void this.refreshConvo()
              this.maybeRecoverFromNetworkError()
            } else {
              this.status = ConvoStatus.Initializing
              void this.setup()
            }
            this.requestPollInterval(ACTIVE_POLL_INTERVAL)
            break
          }
          case ConvoDispatchEvent.Suspend: {
            this.status = ConvoStatus.Suspended
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
          case ConvoDispatchEvent.Error: {
            this.status = ConvoStatus.Error
            this.error = action.payload
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
          case ConvoDispatchEvent.Disable: {
            this.status = ConvoStatus.Disabled
            this.cleanupFirehoseConnection?.()
            this.withdrawRequestedPollInterval()
            break
          }
        }
        break
      }
      case ConvoStatus.Suspended: {
        switch (action.event) {
          case ConvoDispatchEvent.Init: {
            this.reset()
            break
          }
          case ConvoDispatchEvent.Resume: {
            this.reset()
            break
          }
          case ConvoDispatchEvent.Error: {
            this.status = ConvoStatus.Error
            this.error = action.payload
            break
          }
          case ConvoDispatchEvent.Disable: {
            this.status = ConvoStatus.Disabled
            break
          }
        }
        break
      }
      case ConvoStatus.Error: {
        switch (action.event) {
          case ConvoDispatchEvent.Init: {
            this.reset()
            break
          }
          case ConvoDispatchEvent.Resume: {
            this.reset()
            break
          }
          case ConvoDispatchEvent.Suspend: {
            this.status = ConvoStatus.Suspended
            break
          }
          case ConvoDispatchEvent.Error: {
            this.status = ConvoStatus.Error
            this.error = action.payload
            break
          }
          case ConvoDispatchEvent.Disable: {
            this.status = ConvoStatus.Disabled
            break
          }
        }
        break
      }
      case ConvoStatus.Disabled: {
        // can't do anything
        break
      }
      default:
        break
    }

    logger.debug(`dispatch '${action.event}'`, {
      id: this.id,
      prev: prevStatus,
      next: this.status,
    })

    this.commit()
  }

  private reset() {
    this.convo = undefined
    this.snapshot = undefined

    this.status = ConvoStatus.Uninitialized
    this.error = undefined
    this.oldestRev = undefined
    this.latestRev = undefined

    this.pastMessages = new Map()
    this.newMessages = new Map()
    this.pendingMessages = new Map()
    this.pendingReactions = new Map()
    this.isProcessingPendingMessages = false
    this.deletedMessages = new Set()
    this.relatedProfiles = new Map()
    // Shadow updates fired while suspended are missed, so the overlay may be
    // stale - drop it and trust the from-scratch refetch.
    this.profileShadows = new Map()

    this.pendingMessageFailure = null
    this.fetchMessageHistoryError = undefined
    this.firehoseError = undefined
    this.needsResync = false
    this.startNewHistoryGeneration()

    this.dispatch({event: ConvoDispatchEvent.Init})
  }

  maybeRecoverFromNetworkError() {
    if (this.firehoseError) {
      this.firehoseError.retry()
      this.firehoseError = undefined
      this.commit()
    } else {
      void this.batchRetryPendingMessages()
    }

    if (this.fetchMessageHistoryError) {
      const {retry} = this.fetchMessageHistoryError
      this.fetchMessageHistoryError = undefined
      retry()
      this.commit()
    }

    void this.resync()
  }

  private setConvo(convo: chat.bsky.convo.defs.ConvoView) {
    this.convo = parseConvoView(convo, this.senderUserDid) ?? this.convo
    if (this.convo) {
      for (const member of this.convo.members) {
        this.relatedProfiles.set(member.did, member)
      }
    }
    this.applyProfileShadows()
  }

  private updateConvo(convo: Partial<chat.bsky.convo.defs.ConvoView>) {
    if (this.convo) {
      this.convo =
        parseConvoView({...this.convo.view, ...convo}, this.senderUserDid) ??
        this.convo
      for (const member of this.convo.members) {
        this.relatedProfiles.set(member.did, member)
      }
      this.applyProfileShadows()
    }
  }

  /**
   * Initialises the convo with placeholder data, if provided. We still refetch it before rendering the convo,
   * but this allows us to render the convo header immediately.
   */
  private setupPlaceholderData(
    data: NonNullable<ConvoParams['placeholderData']>,
  ) {
    this.setConvo(data.convo)
  }

  private async setup() {
    try {
      const {convo} = await this.fetchConvo()

      this.setConvo(convo)

      /*
       * Some validation prior to `Ready` status
       */
      if (!this.convo) {
        throw new Error('could not find convo')
      }

      const self = this.convo.members.find(m => m.did === this.senderUserDid)

      if (!self) {
        throw new Error('could not find self in convo')
      }

      const userIsDisabled = Boolean(self.chatDisabled)

      if (userIsDisabled) {
        this.dispatch({event: ConvoDispatchEvent.Disable})
      } else {
        this.dispatch({event: ConvoDispatchEvent.Ready})
      }
    } catch (err) {
      const e = err as Error
      if (!isNetworkError(e) && !isErrorMaybeAppPasswordPermissions(e)) {
        logger.error('setup failed', {
          safeMessage: e.message,
        })
      }

      this.dispatch({
        event: ConvoDispatchEvent.Error,
        payload: {
          exception: e,
          code: ConvoErrorCode.InitFailed,
          retry: () => {
            this.reset()
          },
        },
      })
      this.commit()
    }
  }

  init() {
    this.dispatch({event: ConvoDispatchEvent.Init})
  }

  resume() {
    this.dispatch({event: ConvoDispatchEvent.Resume})
  }

  background() {
    this.dispatch({event: ConvoDispatchEvent.Background})
  }

  suspend() {
    this.dispatch({event: ConvoDispatchEvent.Suspend})
  }

  private requestedPollInterval: (() => void) | undefined
  private requestPollInterval(interval: number) {
    this.withdrawRequestedPollInterval()
    this.requestedPollInterval = this.events.requestPollInterval(interval)
  }
  private withdrawRequestedPollInterval() {
    if (this.requestedPollInterval) {
      this.requestedPollInterval()
    }
  }

  private pendingFetchConvo:
    Promise<{convo: chat.bsky.convo.defs.ConvoView}> | undefined
  async fetchConvo() {
    if (this.pendingFetchConvo) return this.pendingFetchConvo

    // non-blocking
    void this.fetchMemberList()

    this.pendingFetchConvo = (async () => {
      try {
        const response = await networkRetry(2, () => {
          return this.chatClient.call(chat.bsky.convo.getConvo, {
            convoId: this.convoId,
          })
        })

        const convo = response.convo

        return {
          convo,
        }
      } finally {
        this.pendingFetchConvo = undefined
      }
    })()

    return this.pendingFetchConvo
  }

  async refreshConvo() {
    try {
      void this.fetchMemberList()
      const {convo} = await this.fetchConvo()
      // throw new Error('UNCOMMENT TO TEST REFRESH FAILURE')
      this.setConvo(convo)
    } catch (err) {
      const e = err as Error
      if (!isNetworkError(e) && !isErrorMaybeAppPasswordPermissions(e)) {
        logger.error(`failed to refresh convo`, {
          safeMessage: e.message,
        })
      }
    }
  }

  // purely for populating `this.relatedProfiles` - we do not pipe it
  // into the ConvoWithDetails. If you want to drive UI based on the member list,
  // use `useListConvoMembersQuery`
  // we shouldn't also block loading off of this - the UI should be resilient
  async fetchMemberList() {
    let cursor: string | undefined
    do {
      const result = await networkRetry(2, () => {
        return this.chatClient.call(chat.bsky.convo.getConvoMembers, {
          convoId: this.convoId,
          limit: 50,
          cursor,
        })
      })
      cursor = result.cursor

      for (const member of result.members) {
        this.relatedProfiles.set(member.did, member)
      }
    } while (cursor)
    this.applyProfileShadows()
  }

  private fetchMessageHistoryError: {retry: () => void} | undefined
  async fetchMessageHistory() {
    logger.debug('fetch message history', {})

    /*
     * If oldestRev is null, we've fetched all history.
     * Needs to explicitly check for `null` since this is initially `undefined`.
     */
    if (this.oldestRev === null) return

    /*
     * Don't fetch again if a fetch is already in progress
     */
    if (this.isFetchingHistory) return

    /*
     * If we've rendered a retry state for history fetching, exit. Upon retry,
     * this will be removed and we'll try again.
     */
    if (this.fetchMessageHistoryError) return

    const generation = this.historyGeneration
    // The log can deliver changes beyond the snapshot returned by this page.
    const updates = new Map<string, chat.bsky.convo.defs.MessageView | null>()
    this.updatesDuringHistory = updates

    try {
      this.isFetchingHistory = true
      this.commit()

      const nextCursor = this.oldestRev // for TS
      const response = await networkRetry(2, () => {
        return this.chatClient.call(chat.bsky.convo.getMessages, {
          cursor: nextCursor,
          convoId: this.convoId,
          limit: HISTORY_PAGE_SIZE,
        })
      })
      const {cursor, messages, relatedProfiles} = response

      /*
       * The loaded messages were replaced while we were fetching (see
       * `resync`), so this page no longer joins up with them.
       */
      if (generation !== this.historyGeneration) return

      // Trust the cursor for pagination. We can't infer "no more pages" from a
      // short page: the server pages by raw rows but strips deleted messages
      // from the response, so a full page containing a deleted message (e.g.
      // from a deleted account) comes back short *with* a valid cursor. Using a
      // count heuristic here would stop history fetching early and hide
      // messages. The tradeoff is one extra empty fetch at the true top.
      this.oldestRev = cursor ?? null

      if (relatedProfiles) {
        for (const profile of relatedProfiles) {
          this.relatedProfiles.set(profile.did, profile)
        }
        this.applyProfileShadows()
      }

      for (const message of messages) {
        if (
          bsky.isType(chat.bsky.convo.defs.messageView, message) ||
          bsky.isType(chat.bsky.convo.defs.deletedMessageView, message) ||
          bsky.isType(chat.bsky.convo.defs.systemMessageView, message)
        ) {
          const update = updates.get(message.id)
          if (update === null) continue

          /*
           * If this message is already in new messages, it was added by the
           * firehose ingestion, and we can safely overwrite it. This trusts
           * the server on ordering, and keeps it in sync.
           */
          if (this.newMessages.has(message.id)) {
            this.newMessages.delete(message.id)
          }
          this.pastMessages.set(
            message.id,
            update && bsky.isType(chat.bsky.convo.defs.messageView, message)
              ? {...message, reactions: update.reactions}
              : message,
          )
        }
      }
    } catch (err) {
      const e = err as Error
      if (!isNetworkError(e) && !isErrorMaybeAppPasswordPermissions(e)) {
        logger.error('failed to fetch message history', {
          safeMessage: e.message,
        })
      }

      if (generation === this.historyGeneration) {
        this.fetchMessageHistoryError = {
          retry: () => {
            void this.fetchMessageHistory()
          },
        }
      }
    } finally {
      // a newer generation may have started its own fetch by now
      if (generation === this.historyGeneration) {
        this.isFetchingHistory = false
        this.updatesDuringHistory = undefined
      }
      this.commit()
    }
  }

  private cleanupFirehoseConnection: (() => void) | undefined
  private setupFirehose() {
    // remove old listeners, if exist
    this.cleanupFirehoseConnection?.()

    // reconnect
    this.cleanupFirehoseConnection = this.events.on(
      event => {
        switch (event.type) {
          case 'connect': {
            this.onFirehoseConnect()
            break
          }
          case 'error': {
            this.onFirehoseError(event.error)
            break
          }
          case 'logs': {
            this.ingestFirehose(event.logs)
            break
          }
          case 'gap': {
            this.onFirehoseGap()
            break
          }
        }
      },
      /*
       * This is VERY important — we only want events for this convo.
       */
      {convoId: this.convoId},
    )
  }

  private firehoseError: MessagesEventBusError | undefined

  onFirehoseConnect() {
    this.firehoseError = undefined
    void this.batchRetryPendingMessages()
    void this.resync()
    this.commit()
  }

  onFirehoseError(error?: MessagesEventBusError) {
    this.firehoseError = error
    this.commit()
  }

  onFirehoseGap() {
    /*
     * Before `Ready`, the first history fetch hasn't happened yet and will
     * load the newest messages anyway. Other states start over on resume.
     */
    if (
      this.status !== ConvoStatus.Ready &&
      this.status !== ConvoStatus.Backgrounded
    ) {
      return
    }
    this.needsResync = true
    void this.resync()
  }

  /**
   * Replaces the loaded messages with the newest page, after the event bus
   * skipped part of the log and the messages we have may no longer join up
   * with what comes next. Unlike `reset`, the convo stays `Ready` and keeps
   * rendering what it has until the new page lands. If this fails,
   * `needsResync` is set again and it runs again on the next connect or
   * resume.
   */
  private async resync() {
    if (!this.needsResync || this.isResyncing) return
    this.isResyncing = true
    /*
     * Cleared before fetching, so that another gap during the fetch sets it
     * again and we fetch once more: this page may predate that gap.
     */
    this.needsResync = false
    const updates = new Map<string, chat.bsky.convo.defs.MessageView | null>()
    this.updatesDuringResync = updates

    const generation = this.historyGeneration
    /*
     * Messages from before the gap are either in the new page, or older than
     * it and no longer contiguous with it. Anything that arrives while we
     * fetch is newer than the gap, so keep that.
     */
    const staleMessageIds = new Set(this.newMessages.keys())

    void this.refreshConvo()

    try {
      const {cursor, messages, relatedProfiles} = await networkRetry(2, () => {
        return this.chatClient.call(chat.bsky.convo.getMessages, {
          convoId: this.convoId,
          limit: HISTORY_PAGE_SIZE,
        })
      })

      // reset() already threw everything away while we were fetching
      if (generation !== this.historyGeneration) return

      this.startNewHistoryGeneration()
      this.oldestRev = cursor ?? null
      this.fetchMessageHistoryError = undefined

      if (relatedProfiles) {
        for (const profile of relatedProfiles) {
          this.relatedProfiles.set(profile.did, profile)
        }
        this.applyProfileShadows()
      }

      this.pastMessages = new Map()
      for (const message of messages) {
        if (
          bsky.isType(chat.bsky.convo.defs.messageView, message) ||
          bsky.isType(chat.bsky.convo.defs.deletedMessageView, message) ||
          bsky.isType(chat.bsky.convo.defs.systemMessageView, message)
        ) {
          this.pastMessages.set(message.id, message)
        }
      }
      for (const id of this.newMessages.keys()) {
        if (staleMessageIds.has(id) || this.pastMessages.has(id)) {
          this.newMessages.delete(id)
        }
      }
      for (const [id, update] of updates) {
        if (update === null) {
          this.pastMessages.delete(id)
          this.newMessages.delete(id)
        } else {
          if (this.pastMessages.has(id)) this.pastMessages.set(id, update)
          if (this.newMessages.has(id)) this.newMessages.set(id, update)
        }
      }

      this.commit()
    } catch (err) {
      const e = err as Error
      if (!isNetworkError(e) && !isErrorMaybeAppPasswordPermissions(e)) {
        logger.error('failed to resync messages', {
          safeMessage: e.message,
        })
      }
      // unless reset() already started over
      if (generation === this.historyGeneration) {
        this.needsResync = true
      }
      return
    } finally {
      this.isResyncing = false
      this.updatesDuringResync = undefined
    }

    // another gap arrived while we were fetching
    if (this.needsResync) void this.resync()
  }

  ingestFirehose(events: chat.bsky.convo.getLog.$OutputBody['logs']) {
    let needsCommit = false

    for (const ev of events) {
      /*
       * If there's a rev, we should handle it. If there's not a rev, we don't
       * know what it is.
       */
      if ('rev' in ev && typeof ev.rev === 'string') {
        const isUninitialized = !this.latestRev
        const isNewEvent = this.latestRev && ev.rev > this.latestRev

        /*
         * We received an event prior to fetching any history, so we can safely
         * use this as the initial history cursor
         */
        if (this.oldestRev === undefined && isUninitialized) {
          this.oldestRev = ev.rev
        }

        /*
         * We only care about new events
         */
        if (isNewEvent || isUninitialized) {
          /*
           * Update rev regardless of if it's a ev type we care about or not
           */
          this.latestRev = ev.rev

          if ('relatedProfiles' in ev && Array.isArray(ev.relatedProfiles)) {
            for (const profile of ev.relatedProfiles) {
              this.relatedProfiles.set(profile.did, profile)
            }
            this.applyProfileShadows()
          }

          if (
            bsky.isType(chat.bsky.convo.defs.logCreateMessage, ev) &&
            bsky.isType(chat.bsky.convo.defs.messageView, ev.message)
          ) {
            /*
             * If this message is already in past messages, the initial
             * history fetch raced this log event and already returned it.
             * Update in place rather than inserting a duplicate into new
             * messages.
             */
            if (this.pastMessages.has(ev.message.id)) {
              this.pastMessages.set(ev.message.id, ev.message)
            } else {
              /**
               * If this message is already in new messages, it was added by our
               * sending logic, and is based on client-ordering. When we receive
               * the "committed" event from the log, we should replace this
               * reference and re-insert in order to respect the order we received
               * from the log.
               */
              if (this.newMessages.has(ev.message.id)) {
                this.newMessages.delete(ev.message.id)
              }
              this.newMessages.set(ev.message.id, ev.message)
            }
            needsCommit = true
          } else if (
            bsky.isType(chat.bsky.convo.defs.logDeleteMessage, ev) &&
            bsky.isType(chat.bsky.convo.defs.deletedMessageView, ev.message)
          ) {
            /*
             * Remove the message itself, and keep its id in `deletedMessages`
             * so any message that quotes it keeps rendering a deleted-message
             * tombstone (see `tombstoneDeletedReplyTo`) rather than reverting
             * to the original hydrated text. We add here rather than relying on
             * the optimistic entry so deletes from elsewhere (e.g. another
             * device) are covered too.
             */
            this.pastMessages.delete(ev.message.id)
            this.newMessages.delete(ev.message.id)
            this.deletedMessages.add(ev.message.id)
            this.updatesDuringResync?.set(ev.message.id, null)
            this.updatesDuringHistory?.set(ev.message.id, null)
            needsCommit = true
          } else if (
            (bsky.isType(chat.bsky.convo.defs.logAddReaction, ev) ||
              bsky.isType(chat.bsky.convo.defs.logRemoveReaction, ev)) &&
            bsky.isType(chat.bsky.convo.defs.messageView, ev.message)
          ) {
            /*
             * Replace the message wholesale if we have it in state. A resync's
             * page may have it even if we don't, so that gets it too.
             */
            this.updatesDuringResync?.set(ev.message.id, ev.message)
            this.updatesDuringHistory?.set(ev.message.id, ev.message)
            if (this.pastMessages.has(ev.message.id)) {
              this.pastMessages.set(ev.message.id, ev.message)
              needsCommit = true
            }
            if (this.newMessages.has(ev.message.id)) {
              this.newMessages.set(ev.message.id, ev.message)
              needsCommit = true
            }
          } else {
            const systemView = toSystemMessageView(ev)
            if (systemView) {
              // same as above: avoid duplicating if history fetch won the race
              if (this.pastMessages.has(systemView.id)) {
                this.pastMessages.set(systemView.id, systemView)
              } else {
                this.newMessages.set(systemView.id, systemView)
              }
              needsCommit = true
            }
          }
        }
      }
    }

    if (needsCommit) {
      this.commit()
    }
  }

  private pendingMessageFailure: 'recoverable' | 'unrecoverable' | null = null

  sendMessage(
    message: chat.bsky.convo.defs.MessageInput,
    optimisticEmbedView?:
      | $Typed<app.bsky.embed.record.View>
      | $Typed<chat.bsky.embed.joinLink.View>,
    optimisticReplyTo?: $Typed<chat.bsky.convo.defs.MessageView>,
  ) {
    // Ignore empty messages for now since they have no other purpose atm
    if (!message.text.trim() && !message.embed) return

    logger.debug('send message', {})

    const tempId = nanoid()

    this.pendingMessageFailure = null
    this.pendingMessages.set(tempId, {
      id: tempId,
      message,
      optimisticEmbedView,
      optimisticReplyTo,
    })
    if (this.convo?.view.status === 'request') {
      this.updateConvo({
        status: 'accepted',
      })
    }
    this.commit()

    if (!this.isProcessingPendingMessages && !this.pendingMessageFailure) {
      void this.processPendingMessages()
    }
  }

  markConvoAccepted() {
    this.updateConvo({
      status: 'accepted',
    })

    this.commit()
  }

  updateMuted(muted: boolean) {
    this.updateConvo({
      muted,
    })

    this.commit()
  }

  updateGroupName(name: string) {
    if (this.convo?.kind !== 'group') {
      throw new Error('updateGroupName can only be called on group convo')
    }

    this.updateConvo({
      kind: {
        ...this.convo.details,
        name,
      },
    })

    this.commit()
  }

  updateGroupMembers(members: GroupConvoMember[], memberCount: number) {
    if (this.convo?.kind !== 'group') {
      throw new Error('updateGroupMembers can only be called on group convo')
    }

    this.updateConvo({
      members,
      kind: {
        ...this.convo.details,
        memberCount,
      },
    })

    this.commit()
  }

  updateJoinLink(joinLink: chat.bsky.group.defs.JoinLinkView | undefined) {
    if (this.convo?.kind !== 'group') {
      throw new Error('updateJoinLink can only be called on group convo')
    }

    this.updateConvo({
      kind: {
        ...this.convo.details,
        joinLink,
      },
    })

    this.commit()
  }

  updateLockStatus(
    lockStatus: chat.bsky.convo.defs.ConvoLockStatus,
    lockStatusModerationOverride: boolean,
  ) {
    if (this.convo?.kind !== 'group') {
      throw new Error('updateLockStatus can only be called on group convo')
    }

    this.updateConvo({
      kind: {
        ...this.convo.details,
        lockStatus,
        lockStatusModerationOverride,
      },
    })

    this.commit()
  }

  async processPendingMessages() {
    logger.debug(
      `processing messages (${this.pendingMessages.size} remaining)`,
      {},
    )

    const queue = this.pendingMessages
    const pendingMessage = Array.from(queue.values()).shift()

    /*
     * If there are no pending messages, we're done.
     */
    if (!pendingMessage) {
      this.isProcessingPendingMessages = false
      return
    }

    try {
      this.isProcessingPendingMessages = true

      const {id, message} = pendingMessage

      const res = await this.chatClient.call(chat.bsky.convo.sendMessage, {
        convoId: this.convoId,
        message,
      })

      // Reset replaces the queue and releases its processing flag.
      if (queue !== this.pendingMessages) return

      // remove from queue
      queue.delete(id)

      this.insertAcknowledgedMessage(res)
      // render new message state, prior to firehose
      this.commit()

      // continue queue processing
      if (queue === this.pendingMessages) await this.processPendingMessages()
    } catch (err) {
      if (queue !== this.pendingMessages) return
      const e = err as Error
      this.isProcessingPendingMessages = false
      this.handleSendMessageFailure(e)
    }
  }

  private insertAcknowledgedMessage(message: chat.bsky.convo.defs.MessageView) {
    const {id} = message
    // History or the log may have already supplied this message.
    if (this.pastMessages.has(id) || this.newMessages.has(id)) return

    this.newMessages.set(id, {
      ...message,
      $type: 'chat.bsky.convo.defs#messageView',
    })
  }

  /*
   * Only a genuine server response (`XrpcResponseError`) carries a status.
   * Transport failures never reach the server, so the lex client throws them
   * as `XrpcFetchError` with no status - those must stay recoverable so the
   * user gets "Tap to retry" when they come back online.
   */
  private handleSendMessageFailure(e: Error | XrpcResponseError) {
    if (e instanceof XrpcResponseError) {
      if (NETWORK_FAILURE_STATUSES.includes(e.status)) {
        this.pendingMessageFailure = 'recoverable'
      } else {
        this.pendingMessageFailure = 'unrecoverable'

        switch (e.message) {
          case 'block between recipient and sender':
            this.emitter.emit('event', {
              type: 'invalidate-block-state',
              accountDids: [
                this.senderUserDid,
                ...this.recipients!.map(r => r.did),
              ],
            })
            break
          case 'Account is disabled':
            this.dispatch({event: ConvoDispatchEvent.Disable})
            break
          case 'Convo not found':
          case 'Account does not exist':
          case 'recipient does not exist':
          case 'recipient requires incoming messages to come from someone they follow':
          case 'recipient has disabled incoming messages':
            break
          default:
            if (!isNetworkError(e)) {
              logger.warn(`handleSendMessageFailure could not handle error`, {
                status: e.status,
                message: e.message,
              })
            }
            break
        }
      }
    } else if (e instanceof XrpcFetchError || isNetworkError(e)) {
      this.pendingMessageFailure = 'recoverable'
    } else {
      this.pendingMessageFailure = 'unrecoverable'

      if (!isErrorMaybeAppPasswordPermissions(e)) {
        logger.error(`handleSendMessageFailure received unknown error`, {
          safeMessage: e.message,
        })
      }
    }

    this.commit()
  }

  async batchRetryPendingMessages() {
    if (this.isProcessingPendingMessages || this.pendingMessageFailure === null)
      return

    const queue = this.pendingMessages
    const messageArray = Array.from(queue.values())
    if (messageArray.length === 0) return

    this.isProcessingPendingMessages = true
    this.pendingMessageFailure = null
    this.commit()

    logger.debug(
      `batch retrying ${this.pendingMessages.size} pending messages`,
      {},
    )

    try {
      const {items} = await this.chatClient.call(
        chat.bsky.convo.sendMessageBatch,
        {
          items: messageArray.map(({message}) => ({
            convoId: this.convoId,
            message,
          })),
        },
      )

      if (queue !== this.pendingMessages) return

      for (const item of items) {
        this.insertAcknowledgedMessage(item)
      }

      for (const pendingMessage of messageArray) {
        queue.delete(pendingMessage.id)
      }

      this.commit()

      logger.debug(`sent ${this.pendingMessages.size} pending messages`, {})
    } catch (err) {
      if (queue !== this.pendingMessages) return
      const e = err as Error
      this.handleSendMessageFailure(e)
      return
    } finally {
      if (queue === this.pendingMessages)
        this.isProcessingPendingMessages = false
    }

    // Messages queued during the batch still need to be sent.
    if (queue === this.pendingMessages) void this.processPendingMessages()
  }

  async deleteMessage(messageId: string) {
    logger.debug('delete message', {})

    this.deletedMessages.add(messageId)
    this.commit()

    try {
      await networkRetry(2, () => {
        return this.chatClient.call(chat.bsky.convo.deleteMessageForSelf, {
          convoId: this.convoId,
          messageId,
        })
      })
    } catch (err) {
      const e = err as Error
      if (!isNetworkError(e) && !isErrorMaybeAppPasswordPermissions(e)) {
        logger.error(`failed to delete message`, {
          safeMessage: e.message,
        })
      }
      this.deletedMessages.delete(messageId)
      this.commit()
      throw e
    }
  }

  on(handler: (event: ConvoEvent) => void) {
    this.emitter.on('event', handler)

    return () => {
      this.emitter.off('event', handler)
    }
  }

  /**
   * When a message is deleted locally, it's removed from the list, but other
   * messages that reply to it still carry a hydrated `replyTo` with the
   * original text until the server re-sends them. Swap that `replyTo` for a
   * deleted-message tombstone so the quote reflects the deletion immediately,
   * matching what the server returns on refresh.
   */
  private tombstoneDeletedReplyTo(
    m: chat.bsky.convo.defs.MessageView,
  ): chat.bsky.convo.defs.MessageView {
    const {replyTo} = m
    if (
      !bsky.isType(chat.bsky.convo.defs.messageView, replyTo) ||
      !this.deletedMessages.has(replyTo.id)
    ) {
      return m
    }
    return {...m, replyTo: toDeletedMessageView(replyTo)}
  }

  /*
   * Items in reverse order, since FlatList inverts
   */
  getItems(): ConvoItem[] {
    const items: ConvoItem[] = []

    this.pastMessages.forEach(m => {
      if (bsky.isType(chat.bsky.convo.defs.messageView, m)) {
        items.unshift({
          type: 'message',
          key: m.id,
          message: this.tombstoneDeletedReplyTo(this.withPendingReactions(m)),
        })
      } else if (bsky.isType(chat.bsky.convo.defs.deletedMessageView, m)) {
        items.unshift({
          type: 'deleted-message',
          key: m.id,
          message: m,
        })
      } else if (bsky.isType(chat.bsky.convo.defs.systemMessageView, m)) {
        items.unshift({
          type: 'system-message',
          key: m.id,
          message: m,
        })
      }
    })

    if (this.fetchMessageHistoryError) {
      items.unshift({
        type: 'error',
        code: ConvoItemError.HistoryFailed,
        key: ConvoItemError.HistoryFailed,
        retry: () => {
          this.maybeRecoverFromNetworkError()
        },
      })
    }

    this.newMessages.forEach(m => {
      if (bsky.isType(chat.bsky.convo.defs.messageView, m)) {
        items.push({
          type: 'message',
          key: m.id,
          message: this.tombstoneDeletedReplyTo(this.withPendingReactions(m)),
        })
      } else if (bsky.isType(chat.bsky.convo.defs.deletedMessageView, m)) {
        items.push({
          type: 'deleted-message',
          key: m.id,
          message: m,
        })
      } else if (bsky.isType(chat.bsky.convo.defs.systemMessageView, m)) {
        items.push({
          type: 'system-message',
          key: m.id,
          message: m,
        })
      }
    })

    this.pendingMessages.forEach(m => {
      const optimisticReplyTo =
        m.optimisticReplyTo && this.deletedMessages.has(m.optimisticReplyTo.id)
          ? toDeletedMessageView(m.optimisticReplyTo)
          : m.optimisticReplyTo
      items.push({
        type: 'pending-message',
        key: m.id,
        message: {
          ...m.message,
          embed: m.optimisticEmbedView,
          replyTo: optimisticReplyTo,
          $type: 'chat.bsky.convo.defs#messageView',
          id: nanoid(),
          rev: '__fake__',
          sentAt: toDatetimeString(new Date()),
          sender: {
            $type: 'chat.bsky.convo.defs#messageViewSender',
            did: this.senderUserDid,
          },
        },
        failed: this.pendingMessageFailure !== null,
        retry:
          this.pendingMessageFailure === 'recoverable'
            ? () => {
                this.maybeRecoverFromNetworkError()
              }
            : undefined,
      })
    })

    if (this.firehoseError) {
      items.push({
        type: 'error',
        code: ConvoItemError.FirehoseFailed,
        key: ConvoItemError.FirehoseFailed,
        retry: () => {
          this.firehoseError?.retry()
        },
      })
    }

    return items.filter(item => {
      if (isConvoItemMessage(item)) {
        return !this.deletedMessages.has(item.message.id)
      }
      return true
    })
  }

  private messageMap(messageId: string) {
    return this.pastMessages.has(messageId)
      ? this.pastMessages
      : this.newMessages
  }

  private ownReaction(
    message: chat.bsky.convo.defs.MessageView,
    emoji: string,
  ) {
    return message.reactions?.find(
      reaction =>
        reaction.sender.did === this.senderUserDid && reaction.value === emoji,
    )
  }

  private withReaction(
    message: chat.bsky.convo.defs.MessageView,
    emoji: string,
    reaction: chat.bsky.convo.defs.ReactionView | undefined,
  ) {
    const current = this.ownReaction(message, emoji)
    if (current === reaction) return message

    const others = message.reactions?.filter(item => item !== current) ?? []
    return {...message, reactions: reaction ? [...others, reaction] : others}
  }

  private withPendingReactions(message: chat.bsky.convo.defs.MessageView) {
    for (const {emoji, reaction} of this.pendingReactions.get(message.id) ??
      []) {
      message = this.withReaction(message, emoji, reaction)
    }
    return message
  }

  async addReaction(messageId: string, emoji: string) {
    const message = this.messageMap(messageId).get(messageId)
    const visible = bsky.isType(chat.bsky.convo.defs.messageView, message)
      ? this.withPendingReactions(message)
      : undefined
    const existing = visible && this.ownReaction(visible, emoji)
    if (
      !existing &&
      (visible?.reactions?.filter(
        reaction => reaction.sender.did === this.senderUserDid,
      ).length ?? 0) >= EMOJI_REACTION_LIMIT
    ) {
      throw new Error('Maximum reactions reached')
    }

    await this.updateReaction(
      messageId,
      emoji,
      existing ?? {
        value: emoji,
        sender: {did: this.senderUserDid},
        createdAt: toDatetimeString(new Date()),
      },
    )
  }

  async removeReaction(messageId: string, emoji: string) {
    await this.updateReaction(messageId, emoji, undefined)
  }

  private async updateReaction(
    messageId: string,
    emoji: string,
    reaction: chat.bsky.convo.defs.ReactionView | undefined,
  ) {
    const queues = this.pendingReactions
    const pending = queues.get(messageId) ?? []
    queues.set(messageId, pending)

    // Order changes to the same emoji. Independent emojis can settle in either order.
    const previous = pending.findLast(update => update.emoji === emoji)?.request
    const send = async () => {
      if (this.pendingReactions !== queues) {
        throw new Error(
          'Reaction request canceled because the conversation was reset',
        )
      }

      const before = this.messageMap(messageId).get(messageId)
      const previousReaction = bsky.isType(
        chat.bsky.convo.defs.messageView,
        before,
      )
        ? this.ownReaction(before, emoji)
        : undefined
      const params = {messageId, value: emoji, convoId: this.convoId}
      const data = reaction
        ? await this.chatClient.call(chat.bsky.convo.addReaction, params)
        : await this.chatClient.call(chat.bsky.convo.removeReaction, params)

      if (this.pendingReactions !== queues) return

      // Keep newer log updates and merge only the reaction this request changed.
      const messages = this.messageMap(messageId)
      const current = messages.get(messageId)
      if (
        bsky.isType(chat.bsky.convo.defs.messageView, current) &&
        this.ownReaction(current, emoji)?.createdAt ===
          previousReaction?.createdAt
      ) {
        messages.set(
          messageId,
          this.withReaction(
            current,
            emoji,
            this.ownReaction(data.message, emoji),
          ),
        )
      }
    }
    const request = previous
      ? previous.then(send, send)
      : Promise.resolve().then(send)
    const update = {emoji, reaction, request}
    pending.push(update)
    this.commit()

    try {
      await request
    } finally {
      pending.splice(pending.indexOf(update), 1)
      if (pending.length === 0) queues.delete(messageId)
      if (queues === this.pendingReactions) this.commit()
    }
  }

  mergeProfileShadow(did: string, shadow: Partial<ProfileShadow>) {
    // Accumulate even if the did isn't held yet - the profile may arrive
    // later via message history or the member list, and must get the shadow.
    this.profileShadows.set(did, {
      ...this.profileShadows.get(did),
      ...shadow,
    })
    if (this.applyProfileShadow(did, shadow)) {
      this.commit()
    }
  }

  /**
   * Re-applies all accumulated shadows. Must be called after any server data
   * lands in `relatedProfiles` or `this.convo`, since raw server profiles
   * would otherwise clobber optimistic state.
   */
  private applyProfileShadows() {
    for (const [did, shadow] of this.profileShadows) {
      this.applyProfileShadow(did, shadow)
    }
  }

  private applyProfileShadow(
    did: string,
    shadow: Partial<ProfileShadow>,
  ): boolean {
    let changed = false

    const related = this.relatedProfiles.get(did)
    if (related && !isProfileShadowApplied(related, shadow)) {
      this.relatedProfiles.set(did, mergeShadow(related, shadow))
      changed = true
    }

    if (this.convo) {
      const next = applyShadowToConvo(this.convo, did, shadow)
      if (next) {
        this.convo = next
        changed = true
      }
    }

    return changed
  }
}

/**
 * Returns a new convo with the shadow merged into the matching member (and
 * `primaryMember`, if it's the same profile), or null if nothing changed.
 */
function applyShadowToConvo(
  convo: ConvoWithDetails,
  did: string,
  shadow: Partial<ProfileShadow>,
): ConvoWithDetails | null {
  const i = convo.members.findIndex(m => m.did === did)
  if (i === -1) return null
  if (isProfileShadowApplied(convo.members[i], shadow)) return null

  // The branches are identical, but narrowing the union is what lets the
  // member arrays keep their per-kind types.
  if (convo.kind === 'group') {
    const members = convo.members.slice()
    members[i] = mergeShadow(members[i], shadow)
    return {
      ...convo,
      members,
      primaryMember:
        convo.primaryMember?.did === did ? members[i] : convo.primaryMember,
    }
  } else {
    const members = convo.members.slice()
    members[i] = mergeShadow(members[i], shadow)
    return {
      ...convo,
      members,
      primaryMember:
        convo.primaryMember.did === did ? members[i] : convo.primaryMember,
    }
  }
}
