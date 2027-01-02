import {type Client, XrpcFetchError, XrpcResponseError} from '@atproto/lex'
import {afterEach, describe, expect, it, jest} from '@jest/globals'

import {Convo} from '#/state/messages/convo/agent'
import {HISTORY_PAGE_SIZE} from '#/state/messages/convo/const'
import {ConvoItemError, ConvoStatus} from '#/state/messages/convo/types'
import {type MessagesEventBus} from '#/state/messages/events/agent'
import {type MessagesEventBusEvent} from '#/state/messages/events/types'
import {chat} from '#/lexicons'

/*
 * The real modules pull in most of the app (Reanimated, GrowthBook, every
 * query), none of which these tests touch.
 */
jest.mock('#/state/cache/profile-shadow', () => ({
  isProfileShadowApplied: () => false,
  listenProfileShadowUpdate: () => () => {},
  mergeShadow: (a: object, b: object) => ({...a, ...b}),
}))
jest.mock('#/alf', () => ({platform: () => undefined}))

const SELF = 'did:plc:self'
const OTHER = 'did:plc:other'
const CONVO_ID = 'convo'

/** Revs compare as strings, so pad them to keep that in numeric order. */
function rev(n: number) {
  return n.toString().padStart(13, '0')
}

function message(n: number) {
  return {
    $type: 'chat.bsky.convo.defs#messageView',
    id: `m${n}`,
    rev: rev(n),
    text: `message ${n}`,
    sender: {did: n % 2 ? OTHER : SELF},
    sentAt: new Date(n * 1000).toISOString(),
  } as chat.bsky.convo.defs.MessageView
}

function reacted(m: chat.bsky.convo.defs.MessageView) {
  return {
    ...m,
    reactions: [
      {value: '👍', sender: {did: SELF}, createdAt: new Date().toISOString()},
    ],
  } as chat.bsky.convo.defs.MessageView
}

function deleted(m: chat.bsky.convo.defs.MessageView) {
  const {id, rev, sender, sentAt} = m
  return {
    $type: 'chat.bsky.convo.defs#deletedMessageView',
    id,
    rev,
    sender,
    sentAt,
  }
}

/** A log of the given type, e.g. `logCreateMessage`, about `message`. */
function log(type: string, n: number, message: object) {
  return {
    $type: `chat.bsky.convo.defs#${type}`,
    rev: rev(n),
    convoId: CONVO_ID,
    message,
  } as unknown as chat.bsky.convo.getLog.$OutputBody['logs'][number]
}

/** `["m{from}", ..., "m{to}"]` */
function ids(from: number, to: number) {
  return Array.from({length: to - from + 1}, (_, i) => `m${from + i}`)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: Error) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return {promise, resolve, reject}
}

/**
 * A chat service with one direct convo holding messages 1 to `latest`, paged
 * newest first like the real `getMessages`.
 */
function createFakeChatService({latest}: {latest: number}) {
  const convoView = {
    id: CONVO_ID,
    rev: rev(0),
    members: [
      {did: SELF, handle: 'self.test'},
      {did: OTHER, handle: 'other.test'},
    ],
    kind: {$type: 'chat.bsky.convo.defs#directConvo'},
    muted: false,
    unreadCount: 0,
    status: 'accepted',
  }
  /*
   * `historyHeld` holds pages of history, and `newestHeld` the newest page,
   * until `release`. Either way the page is read when the call is made.
   */
  const state = {
    latest,
    historyHeld: false,
    newestHeld: false,
    historyError: undefined as Error | undefined,
    sendMessageError: undefined as Error | undefined,
    sendResponse: undefined as
      Promise<chat.bsky.convo.defs.MessageView> | undefined,
    reactionResponse: undefined as
      | ((
          emoji: string,
        ) => Promise<{message: chat.bsky.convo.defs.MessageView}>)
      | undefined,
    batchResponse: undefined as
      | Promise<{
          items: chat.bsky.convo.defs.MessageView[]
        }>
      | undefined,
  }
  const heldPages: (() => void)[] = []

  const call = jest.fn(
    async (
      method: unknown,
      params: {cursor?: string; limit?: number; value?: string},
    ) => {
      if (method === chat.bsky.convo.getConvo) return {convo: convoView}
      if (method === chat.bsky.convo.getConvoMembers) {
        return {members: convoView.members}
      }
      if (method === chat.bsky.convo.getMessages) {
        if (state.historyError) throw state.historyError
        const newest = params.cursor ? Number(params.cursor) - 1 : state.latest
        const oldest = Math.max(1, newest - params.limit! + 1)
        const messages = []
        for (let n = newest; n >= oldest; n--) messages.push(message(n))
        if (params.cursor ? state.historyHeld : state.newestHeld) {
          await new Promise<void>(resolve => heldPages.push(resolve))
        }
        return {messages, cursor: oldest > 1 ? rev(oldest) : undefined}
      }
      if (method === chat.bsky.convo.sendMessage) {
        if (state.sendMessageError) throw state.sendMessageError
        state.latest += 1
        return state.sendResponse ?? message(state.latest)
      }
      if (method === chat.bsky.convo.sendMessageBatch && state.batchResponse) {
        return state.batchResponse
      }
      if (
        (method === chat.bsky.convo.addReaction ||
          method === chat.bsky.convo.removeReaction) &&
        state.reactionResponse &&
        params.value !== undefined
      ) {
        return state.reactionResponse(params.value)
      }
      throw new Error('unexpected method')
    },
  )

  return {
    client: {call, assertDid: SELF} as unknown as Client,
    call,
    state,
    getMessagesCalls() {
      return call.mock.calls.filter(
        ([method]) => method === chat.bsky.convo.getMessages,
      )
    },
    release() {
      state.historyHeld = false
      state.newestHeld = false
      for (const release of heldPages.splice(0)) release()
    },
  }
}

function createFakeEventBus() {
  const handlers = new Set<(event: MessagesEventBusEvent) => void>()
  return {
    bus: {
      on(handler: (event: MessagesEventBusEvent) => void) {
        handlers.add(handler)
        return () => {
          handlers.delete(handler)
        }
      },
      requestPollInterval: () => () => {},
      getLatestRev: () => undefined,
    } as unknown as MessagesEventBus,
    emit(event: MessagesEventBusEvent) {
      for (const handler of handlers) handler(event)
    },
  }
}

async function flush() {
  for (let i = 0; i < 5; i++) {
    await new Promise(resolve => setTimeout(resolve, 0))
  }
}

async function createConvo({
  latest = 10,
  holdInitialHistory = false,
}: {latest?: number; holdInitialHistory?: boolean} = {}) {
  const service = createFakeChatService({latest})
  service.state.newestHeld = holdInitialHistory
  const events = createFakeEventBus()
  const convo = new Convo({
    convoId: CONVO_ID,
    chatClient: service.client,
    events: events.bus,
  })
  const statuses: ConvoStatus[] = []
  convo.subscribe(() => statuses.push(convo.getSnapshot().status))
  await flush()
  return {convo, service, events, statuses}
}

function findMessage(convo: Convo, id: string) {
  const state = convo.getSnapshot()
  if (!('items' in state)) return
  for (const item of state.items) {
    if (item.type === 'message' && item.message.id === id) return item.message
  }
}

function pendingMessage(convo: Convo) {
  const state = convo.getSnapshot()
  if (!('items' in state)) return
  for (const item of state.items) {
    if (item.type === 'pending-message') return item
  }
}

function messageIds(convo: Convo) {
  const state = convo.getSnapshot()
  if (!('items' in state)) return []
  return state.items.flatMap(item =>
    item.type === 'message' ? [item.message.id] : [],
  )
}

describe(`#/state/messages/convo`, () => {
  describe(`init`, () => {
    it.todo(`fails if sender and recipients aren't found`)
    it.todo(`cannot re-initialize from a non-unintialized state`)
    it.todo(`can re-initialize from a failed state`)
  })

  describe(`resume`, () => {
    it.todo(`restores previous state if resume fails`)
  })

  describe(`suspend`, () => {
    it.todo(`cannot be interacted with when suspended`)
    it.todo(`polling is stopped when suspended`)
  })

  describe(`read states`, () => {
    it.todo(`should mark messages as read as they come in`)
  })

  describe(`history fetching`, () => {
    it.todo(`fetches initial chat history`)
    it.todo(`fetches additional chat history`)
    it.todo(`handles history fetch failure`)
    it.todo(`does not insert deleted messages`)

    it(`fetches the failed page when the history retry is pressed`, async () => {
      const {convo, service} = await createConvo({
        latest: HISTORY_PAGE_SIZE + 1,
      })
      service.state.historyError = new TypeError('Network request failed')
      await convo.fetchMessageHistory()

      const error = convo.getItems().find(item => item.type === 'error')
      expect(error?.code).toBe(ConvoItemError.HistoryFailed)
      const requests = service.getMessagesCalls().length
      service.state.historyError = undefined
      error?.retry?.()
      await flush()

      expect(service.getMessagesCalls()).toHaveLength(requests + 1)
      expect(messageIds(convo)).toContain('m1')
      expect(convo.getItems().some(item => item.type === 'error')).toBe(false)
    })

    it.each(['visible', 'unloaded'] as const)(
      `keeps a reaction received while history is loading a %s message`,
      async visibility => {
        const {convo, events, service} = await createConvo({
          holdInitialHistory: true,
        })
        const msg = message(10)
        if (visibility === 'visible') {
          events.emit({type: 'logs', logs: [log('logCreateMessage', 10, msg)]})
        }

        const confirmed = reacted(msg)
        events.emit({
          type: 'logs',
          logs: [log('logAddReaction', 11, confirmed)],
        })
        service.release()
        await flush()

        expect(findMessage(convo, msg.id)?.reactions).toEqual(
          confirmed.reactions,
        )
        expect(messageIds(convo).filter(id => id === msg.id)).toHaveLength(1)
      },
    )
  })

  describe(`sending messages`, () => {
    it.todo(`optimistically adds sending messages`)
    it.todo(`sends messages in order`)
    it.todo(`failed message send fails all sending messages`)
    it.todo(`can retry all failed messages via retry ConvoItem`)

    it(`can retry a message that failed because the device is offline`, async () => {
      const {convo, service} = await createConvo()
      service.state.sendMessageError = new XrpcFetchError(
        chat.bsky.convo.sendMessage.main,
        new TypeError('Network request failed'),
      )

      convo.sendMessage({text: 'hello'})
      await flush()

      const pending = pendingMessage(convo)
      expect(pending?.failed).toBe(true)
      expect(pending?.retry).toBeInstanceOf(Function)
    })

    it(`cannot retry a message the server rejected`, async () => {
      const {convo, service} = await createConvo()
      service.state.sendMessageError = new XrpcResponseError(
        chat.bsky.convo.sendMessage.main,
        new Response(null, {status: 400}),
        {
          encoding: 'application/json',
          body: {
            error: 'InvalidRequest',
            message: 'recipient has disabled incoming messages',
          },
        },
      )

      convo.sendMessage({text: 'hello'})
      await flush()

      const pending = pendingMessage(convo)
      expect(pending?.failed).toBe(true)
      expect(pending?.retry).toBeUndefined()
    })

    it(`marks a blocked message as failed and refreshes both profiles`, async () => {
      const {convo, service} = await createConvo()
      const onEvent = jest.fn()
      convo.on(onEvent)
      service.state.sendMessageError = new XrpcResponseError(
        chat.bsky.convo.sendMessage.main,
        new Response(null, {status: 400}),
        {
          encoding: 'application/json',
          body: {
            error: 'InvalidRequest',
            message: 'block between recipient and sender',
          },
        },
      )

      convo.sendMessage({text: 'hello'})
      await flush()

      const pending = pendingMessage(convo)
      expect(pending?.failed).toBe(true)
      expect(pending?.retry).toBeUndefined()
      expect(onEvent).toHaveBeenCalledWith({
        type: 'invalidate-block-state',
        accountDids: [SELF, OTHER],
      })
    })

    it(`sends newly queued messages after the retry batch finishes`, async () => {
      const {convo, service} = await createConvo()
      service.state.sendMessageError = new XrpcFetchError(
        chat.bsky.convo.sendMessage.main,
        new TypeError('Network request failed'),
      )
      convo.sendMessage({text: 'first'})
      await flush()

      service.state.sendMessageError = undefined
      const batch = deferred<{items: chat.bsky.convo.defs.MessageView[]}>()
      service.state.batchResponse = batch.promise
      pendingMessage(convo)?.retry?.()
      convo.sendMessage({text: 'second'})

      const sends = () =>
        service.call.mock.calls.filter(
          ([method]) => method === chat.bsky.convo.sendMessage,
        )
      expect(sends()).toHaveLength(1)

      service.state.latest += 1
      batch.resolve({items: [message(service.state.latest)]})
      await flush()
      expect(sends()).toHaveLength(2)
      expect(sends()[1]?.[1]).toMatchObject({message: {text: 'second'}})
      expect(messageIds(convo).slice(-2)).toEqual(['m11', 'm12'])
    })

    it.each(['succeeds', 'fails'] as const)(
      `keeps the new queue independent when a batch %s after reset`,
      async outcome => {
        const {convo, service} = await createConvo()
        const networkError = new XrpcFetchError(
          chat.bsky.convo.sendMessage.main,
          new TypeError('Network request failed'),
        )
        service.state.sendMessageError = networkError
        convo.sendMessage({text: 'before reset'})
        await flush()

        const batch = deferred<{items: chat.bsky.convo.defs.MessageView[]}>()
        service.state.batchResponse = batch.promise
        pendingMessage(convo)?.retry?.()
        convo.suspend()
        convo.resume()
        await flush()
        expect(convo.getSnapshot().status).toBe(ConvoStatus.Ready)

        const next = deferred<chat.bsky.convo.defs.MessageView>()
        const call = service.call.getMockImplementation()!
        service.state.sendMessageError = undefined
        service.call.mockImplementation((method, params) => {
          if (method === chat.bsky.convo.sendMessage) return next.promise
          return call(method, params)
        })
        service.call.mockClear()
        convo.sendMessage({text: 'after reset'})
        const sends = () =>
          service.call.mock.calls.filter(
            ([method]) => method === chat.bsky.convo.sendMessage,
          )
        expect(sends()).toHaveLength(1)

        if (outcome === 'succeeds') batch.resolve({items: [message(100)]})
        else batch.reject(networkError)
        await flush()
        expect(messageIds(convo)).not.toContain('m100')
        expect(pendingMessage(convo)?.failed).toBe(false)

        convo.sendMessage({text: 'queued after reset'})
        expect(sends()).toHaveLength(1)
        service.state.latest += 1
        service.call.mockImplementation(call)
        next.resolve(message(service.state.latest))
        await flush()
        expect(sends()).toHaveLength(2)
        expect(messageIds(convo).slice(-2)).toEqual(['m11', 'm12'])
      },
    )

    it.each(['single', 'batch'] as const)(
      `keeps one row when history arrives before a %s send acknowledgment`,
      async mode => {
        const {convo, events, service} = await createConvo()
        const sent = message(11)
        const single = deferred<chat.bsky.convo.defs.MessageView>()
        const batch = deferred<{items: chat.bsky.convo.defs.MessageView[]}>()

        if (mode === 'single') {
          service.state.sendResponse = single.promise
          convo.sendMessage({text: sent.text})
        } else {
          service.state.sendMessageError = new XrpcFetchError(
            chat.bsky.convo.sendMessage.main,
            new TypeError('Network request failed'),
          )
          convo.sendMessage({text: sent.text})
          await flush()
          service.state.batchResponse = batch.promise
          pendingMessage(convo)?.retry?.()
          service.state.latest += 1
        }

        events.emit({type: 'gap'})
        await flush()
        expect(messageIds(convo).filter(id => id === sent.id)).toHaveLength(1)

        single.resolve(sent)
        batch.resolve({items: [sent]})
        await flush()
        expect(messageIds(convo).filter(id => id === sent.id)).toHaveLength(1)
        expect(pendingMessage(convo)).toBeUndefined()
      },
    )
    it.todo(
      `successfully sent messages are re-ordered, if needed, by events received from server`,
    )
    it.todo(`pending messages are cleaned up from state after firehose event`)
  })

  describe(`deleting messages`, () => {
    it.todo(`messages are optimistically deleted from the chat`)
    it.todo(`messages are confirmed deleted via events from the server`)
    it.todo(`deleted messages are cleaned up from state after firehose event`)
  })

  describe.each(['add', 'remove'] as const)(`optimistic reaction %s`, mode => {
    it(`keeps just the history row when the reaction fails after a page merge`, async () => {
      const {convo, events, service} = await createConvo({
        holdInitialHistory: true,
      })
      const msg = mode === 'add' ? message(10) : reacted(message(10))
      events.emit({type: 'logs', logs: [log('logCreateMessage', 10, msg)]})

      const response = deferred<never>()
      service.state.reactionResponse = () => response.promise
      const request = (
        mode === 'add'
          ? convo.addReaction(msg.id, '👍')
          : convo.removeReaction(msg.id, '👍')
      ).catch(error => error)

      service.release()
      await flush()
      const failure = new Error('request failed')
      response.reject(failure)
      await expect(request).resolves.toBe(failure)
      expect(messageIds(convo).filter(id => id === msg.id)).toHaveLength(1)
    })

    it(`keeps a confirmed reaction that arrives before the local request fails`, async () => {
      const {convo, events, service} = await createConvo()
      const msg = mode === 'add' ? message(10) : reacted(message(10))
      events.emit({type: 'logs', logs: [log('logCreateMessage', 10, msg)]})

      const response = deferred<never>()
      service.state.reactionResponse = () => response.promise
      const request = (
        mode === 'add'
          ? convo.addReaction(msg.id, '👍')
          : convo.removeReaction(msg.id, '👍')
      ).catch(error => error)

      const confirmed = {
        ...msg,
        reactions: [
          ...(msg.reactions ?? []),
          {value: '🎉', sender: {did: OTHER}, createdAt: msg.sentAt},
        ],
      }
      events.emit({type: 'logs', logs: [log('logAddReaction', 11, confirmed)]})
      const failure = new Error('request failed')
      response.reject(failure)
      await expect(request).resolves.toBe(failure)
      expect(findMessage(convo, msg.id)?.reactions).toEqual(confirmed.reactions)
    })
  })

  it.each(['failure first', 'success first'] as const)(
    `restores only the failed removal when two reactions overlap (%s)`,
    async order => {
      const {convo, events, service} = await createConvo()
      const msg = message(10)
      const first: chat.bsky.convo.defs.ReactionView = {
        value: '👍',
        sender: {did: SELF},
        createdAt: msg.sentAt,
      }
      const second = {...first, value: '🎉'}
      events.emit({
        type: 'logs',
        logs: [
          log('logCreateMessage', 10, {...msg, reactions: [first, second]}),
        ],
      })

      const failed = deferred<never>()
      const succeeded = deferred<{message: chat.bsky.convo.defs.MessageView}>()
      service.state.reactionResponse = emoji =>
        emoji === first.value ? failed.promise : succeeded.promise

      const firstRemoval = convo
        .removeReaction(msg.id, first.value)
        .catch(error => error)
      const secondRemoval = convo.removeReaction(msg.id, second.value)
      expect(findMessage(convo, msg.id)?.reactions).toEqual([])
      const failure = new Error('first removal failed')

      if (order === 'failure first') {
        failed.reject(failure)
        expect(await firstRemoval).toBe(failure)
        expect(findMessage(convo, msg.id)?.reactions).toEqual([first])
        succeeded.resolve({message: {...msg, reactions: [first]}})
        await secondRemoval
      } else {
        succeeded.resolve({message: {...msg, reactions: [first]}})
        await secondRemoval
        expect(findMessage(convo, msg.id)?.reactions).toEqual([])
        failed.reject(failure)
        expect(await firstRemoval).toBe(failure)
      }
      expect(findMessage(convo, msg.id)?.reactions).toEqual([first])
    },
  )

  it(`sends changes to the same reaction in tap order`, async () => {
    const {convo, service} = await createConvo()
    const msg = message(10)
    const adding = deferred<{message: chat.bsky.convo.defs.MessageView}>()
    const removing = deferred<{message: chat.bsky.convo.defs.MessageView}>()
    const response =
      jest.fn<
        (emoji: string) => Promise<{message: chat.bsky.convo.defs.MessageView}>
      >()
    response
      .mockReturnValueOnce(adding.promise)
      .mockReturnValueOnce(removing.promise)
    service.state.reactionResponse = response

    const add = convo.addReaction(msg.id, '👍')
    const remove = convo.removeReaction(msg.id, '👍')
    await flush()
    expect(response).toHaveBeenCalledTimes(1)
    expect(findMessage(convo, msg.id)?.reactions ?? []).toEqual([])

    adding.resolve({message: reacted(msg)})
    await add
    await flush()
    expect(response).toHaveBeenCalledTimes(2)
    removing.resolve({message: msg})
    await remove
    expect(findMessage(convo, msg.id)?.reactions ?? []).toEqual([])
  })

  it(`rejects a queued reaction change canceled by a conversation reset`, async () => {
    const {convo, service} = await createConvo()
    const msg = message(10)
    const adding = deferred<{message: chat.bsky.convo.defs.MessageView}>()
    const response = jest.fn(() => adding.promise)
    service.state.reactionResponse = response

    const add = convo.addReaction(msg.id, '👍')
    const removalResult = convo
      .removeReaction(msg.id, '👍')
      .catch(error => error)
    await flush()
    expect(response).toHaveBeenCalledTimes(1)

    convo.suspend()
    convo.resume()
    await flush()
    expect(convo.getSnapshot().status).toBe(ConvoStatus.Ready)

    adding.resolve({message: reacted(msg)})
    await expect(add).resolves.toBeUndefined()
    expect(await removalResult).toEqual(
      new Error('Reaction request canceled because the conversation was reset'),
    )
    expect(response).toHaveBeenCalledTimes(1)
  })

  describe(`log handling`, () => {
    it.todo(`updates rev to latest message received`)
    it.todo(`only handles log events for this convoId`)
    it.todo(`does not insert deleted messages`)
  })

  describe(`item ordering`, () => {
    it.todo(`pending items are first, and in order`)
    it.todo(`new message items are next, and in order`)
    it.todo(`past message items are next, and in order`)
  })

  describe(`resuming`, () => {
    afterEach(() => {
      jest.restoreAllMocks()
    })

    it(`keeps its messages however long it was in the background`, async () => {
      const {convo, service, statuses} = await createConvo()
      expect(messageIds(convo)).toEqual(ids(1, 10))

      convo.background()
      const aDayLater = Date.now() + 24 * 60 * 60e3
      jest.spyOn(Date, 'now').mockReturnValue(aDayLater)
      statuses.length = 0
      convo.resume()
      await flush()

      expect(statuses).not.toContain(ConvoStatus.Initializing)
      expect(convo.getSnapshot().status).toBe(ConvoStatus.Ready)
      expect(messageIds(convo)).toEqual(ids(1, 10))
      expect(service.getMessagesCalls()).toHaveLength(1)
    })
  })

  describe(`gaps in the log`, () => {
    it(`swaps in the newest messages without unloading the list`, async () => {
      const {convo, service, events, statuses} = await createConvo()

      // a message that arrived live, before the gap
      service.state.latest = 11
      events.emit({
        type: 'logs',
        logs: [log('logCreateMessage', 11, message(11))],
      })
      expect(messageIds(convo)).toEqual(ids(1, 11))

      // then the bus fell too far behind to replay the log
      const latest = 11 + HISTORY_PAGE_SIZE * 3
      service.state.latest = latest
      statuses.length = 0
      events.emit({type: 'gap'})
      await flush()

      expect(statuses.length).toBeGreaterThan(0)
      expect(new Set(statuses)).toEqual(new Set([ConvoStatus.Ready]))
      expect(messageIds(convo)).toEqual(
        ids(latest - HISTORY_PAGE_SIZE + 1, latest),
      )

      // and pages back from the new messages
      await convo.fetchMessageHistory()
      expect(messageIds(convo)).toEqual(
        ids(latest - HISTORY_PAGE_SIZE * 2 + 1, latest),
      )
    })

    it(`drops a page of history that was in flight during the gap`, async () => {
      const {convo, service, events} = await createConvo({latest: 100})
      expect(messageIds(convo)).toEqual(ids(100 - HISTORY_PAGE_SIZE + 1, 100))

      service.state.historyHeld = true
      const staleFetch = convo.fetchMessageHistory()
      await flush()

      service.state.latest = 1000
      events.emit({type: 'gap'})
      await flush()
      const newest = ids(1000 - HISTORY_PAGE_SIZE + 1, 1000)
      expect(messageIds(convo)).toEqual(newest)

      service.release()
      await staleFetch
      expect(messageIds(convo)).toEqual(newest)

      // the stale fetch doesn't block paging back from the new messages
      await convo.fetchMessageHistory()
      expect(messageIds(convo)).toEqual(
        ids(1000 - HISTORY_PAGE_SIZE * 2 + 1, 1000),
      )
    })

    it(`fetches again when another gap arrives while it fetches`, async () => {
      const {convo, service, events} = await createConvo()

      service.state.newestHeld = true
      service.state.latest = 500
      events.emit({type: 'gap'})
      await flush()

      // the page above was read before this second gap
      service.state.latest = 1000
      events.emit({type: 'gap'})
      await flush()

      service.release()
      await flush()

      expect(messageIds(convo)).toEqual(ids(1000 - HISTORY_PAGE_SIZE + 1, 1000))
      // the first page, then one per gap
      expect(service.getMessagesCalls()).toHaveLength(3)
    })

    it(`keeps reactions and deletions that arrive while it fetches`, async () => {
      const {convo, service, events} = await createConvo()
      expect(messageIds(convo)).toEqual(ids(1, 10))

      // the newest page will hold 1 to 20, as they were before the logs below
      service.state.newestHeld = true
      service.state.latest = 20
      events.emit({type: 'gap'})
      await flush()

      events.emit({
        type: 'logs',
        logs: [
          // loaded already
          log('logAddReaction', 21, reacted(message(10))),
          log('logDeleteMessage', 22, deleted(message(9))),
          // not loaded yet, but on the page
          log('logAddReaction', 23, reacted(message(15))),
        ],
      })
      service.release()
      await flush()

      expect(messageIds(convo)).toEqual([...ids(1, 8), ...ids(10, 20)])
      expect(findMessage(convo, 'm10')?.reactions).toHaveLength(1)
      expect(findMessage(convo, 'm15')?.reactions).toHaveLength(1)
    })
  })
})
