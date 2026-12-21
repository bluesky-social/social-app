import {composerReducer, createComposerState, type PostAction} from './composer'

jest.mock('#/state/gallery', () => ({
  createInitialImages: jest.fn(),
}))
jest.mock('#/logger', () => ({
  logger: {
    warn: jest.fn(),
  },
}))
jest.mock('#/state/queries/postgate/util', () => ({
  createPostgateRecord: jest.fn(() => ({})),
}))
jest.mock('#/state/queries/threadgate', () => ({
  threadgateRecordToAllowUISetting: jest.fn(() => []),
}))

function createState() {
  return createComposerState({
    initText: undefined,
    initMention: undefined,
    initImageUris: undefined,
    initQuoteUri: undefined,
    initInteractionSettings: undefined,
  })
}

describe('composerReducer', () => {
  it('preselects the requested topic for the first post only', () => {
    const topic = {value: 'Config2026'}
    const state = createComposerState({
      initText: undefined,
      initTopic: topic,
      initMention: undefined,
      initImageUris: undefined,
      initQuoteUri: undefined,
      initInteractionSettings: undefined,
    })

    const next = composerReducer(state, {type: 'add_post'})
    expect(next.thread.posts.map(post => post.topic)).toEqual([
      topic,
      undefined,
    ])
  })

  it('keeps a topic on the post it was selected for and lets it be cleared', () => {
    let state = composerReducer(createState(), {type: 'add_post'})
    const first = state.thread.posts[0]
    const topic = {value: 'Config2026'}
    state = composerReducer(state, {
      type: 'update_post',
      postId: first.id,
      postAction: {type: 'update_topic', topic},
    })

    expect(state.thread.posts[0].topic).toEqual(topic)
    expect(state.thread.posts[0].richtext).toBe(first.richtext)
    expect(state.thread.posts[1].topic).toBeUndefined()

    state = composerReducer(state, {
      type: 'update_post',
      postId: first.id,
      postAction: {type: 'update_topic', topic: undefined},
    })

    expect(state.thread.posts[0].topic).toBeUndefined()
  })

  describe('add_post', () => {
    it('selects the appended post and requests focus', () => {
      const state = createState()

      const nextState = composerReducer(state, {type: 'add_post'})

      expect(nextState.thread.posts).toHaveLength(2)
      expect(nextState.activePostIndex).toBe(1)
      expect(nextState.mutableNeedsFocusActive).toBe(true)
    })

    it('selects a post inserted in the middle of a thread', () => {
      let state = createState()
      state = composerReducer(state, {type: 'add_post'})
      state = composerReducer(state, {type: 'add_post'})

      const lastPostId = state.thread.posts[2].id
      state = composerReducer(state, {
        type: 'focus_post',
        postId: state.thread.posts[0].id,
      })

      const nextState = composerReducer(state, {type: 'add_post'})

      expect(nextState.thread.posts).toHaveLength(4)
      expect(nextState.activePostIndex).toBe(1)
      expect(nextState.thread.posts[2].id).not.toBe(lastPostId)
      expect(nextState.thread.posts[3].id).toBe(lastPostId)
      expect(nextState.mutableNeedsFocusActive).toBe(true)
    })
  })

  describe('poll', () => {
    function updatePost(
      state: ReturnType<typeof createState>,
      postAction: PostAction,
    ) {
      return composerReducer(state, {
        type: 'update_post',
        postId: state.thread.posts[0].id,
        postAction,
      })
    }

    it('adds a link card alongside a poll', () => {
      let state = updatePost(createState(), {type: 'poll_add'})
      state = updatePost(state, {
        type: 'embed_add_uri',
        uri: 'https://example.com',
      })

      expect(state.thread.posts[0].poll).toBeDefined()
      expect(state.thread.posts[0].embed.link?.uri).toBe('https://example.com')
    })

    it('adds a poll to a post with a link card', () => {
      let state = updatePost(createState(), {
        type: 'embed_add_uri',
        uri: 'https://example.com',
      })
      state = updatePost(state, {type: 'poll_add'})

      expect(state.thread.posts[0].poll).toBeDefined()
      expect(state.thread.posts[0].embed.link).toBeDefined()
    })

    it('ignores a quote added while a poll is attached', () => {
      let state = updatePost(createState(), {type: 'poll_add'})
      state = updatePost(state, {
        type: 'embed_add_uri',
        uri: 'https://bsky.app/profile/bob.test/post/3kquote',
      })

      expect(state.thread.posts[0].poll).toBeDefined()
      expect(state.thread.posts[0].embed.quote).toBeUndefined()
    })

    it.each([
      'https://bsky.app/profile/bob.test/feed/hot',
      'https://bsky.app/profile/bob.test/lists/3klist',
      'https://bsky.app/starter-pack/bob.test/3kpack',
      'https://bsky.app/start/bob.test/3kpack',
      'https://go.bsky.app/AbCdEf',
    ] as const)(
      'ignores a record link added while a poll is attached: %s',
      uri => {
        let state = updatePost(createState(), {type: 'poll_add'})
        state = updatePost(state, {type: 'embed_add_uri', uri})

        expect(state.thread.posts[0].poll).toBeDefined()
        expect(state.thread.posts[0].embed.link).toBeUndefined()
      },
    )

    it('does not add a poll to a post with a feed card', () => {
      let state = updatePost(createState(), {
        type: 'embed_add_uri',
        uri: 'https://bsky.app/profile/bob.test/feed/hot',
      })
      state = updatePost(state, {type: 'poll_add'})

      expect(state.thread.posts[0].poll).toBeUndefined()
    })

    it('does not add a poll to a post with a quote', () => {
      let state = updatePost(createState(), {
        type: 'embed_add_uri',
        uri: 'https://bsky.app/profile/bob.test/post/3kquote',
      })
      state = updatePost(state, {type: 'poll_add'})

      expect(state.thread.posts[0].poll).toBeUndefined()
    })

    it('starts with the default theme and keeps a chosen one', () => {
      let state = updatePost(createState(), {type: 'poll_add'})
      expect(state.thread.posts[0].poll?.theme).toBe('default')

      state = updatePost(state, {type: 'poll_set_theme', theme: 'green'})
      state = updatePost(state, {type: 'poll_add_option'})

      expect(state.thread.posts[0].poll?.theme).toBe('green')
    })
  })
})

describe('createComposerState', () => {
  const quoteUri = 'at://did:plc:alice/app.bsky.feed.post/3kquote'

  it('quotes the post at initQuoteUri', () => {
    const state = createComposerState({
      initText: undefined,
      initMention: undefined,
      initImageUris: undefined,
      initQuoteUri: quoteUri,
      initInteractionSettings: undefined,
    })

    expect(state.thread.posts[0].embed.quote).toEqual({
      type: 'link',
      uri: 'https://bsky.app/profile/did:plc:alice/post/3kquote',
    })
  })

  it('prefers initQuoteUri over a post link in initText', () => {
    const state = createComposerState({
      initText: 'look https://bsky.app/profile/bob.test/post/3kother',
      initMention: undefined,
      initImageUris: undefined,
      initQuoteUri: quoteUri,
      initInteractionSettings: undefined,
    })

    expect(state.thread.posts[0].embed.quote?.uri).toBe(
      'https://bsky.app/profile/did:plc:alice/post/3kquote',
    )
  })
})
