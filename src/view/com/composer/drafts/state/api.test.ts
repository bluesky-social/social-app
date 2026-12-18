import {Client, lexToJson} from '@atproto/lex'
import {toDatetimeString} from '@atproto/syntax'

import {type ComposerState} from '#/view/com/composer/state/composer'
import {app} from '#/lexicons'
import {composerStateToDraft, draftToComposerPosts} from './api'

jest.unmock('multiformats/cid')
jest.mock('#/lib/api/resolve', () => ({}))
jest.mock('#/lib/deviceName', () => ({getDeviceName: () => 'Test device'}))
jest.mock('#/lib/media/manip', () => ({}))
jest.mock('#/lib/media/video/util', () => ({}))
jest.mock('#/view/com/composer/state/composer', () => ({
  LEGACY_IMAGES_EMBED_MAX: 4,
}))
jest.mock('#/analytics/identifiers', () => ({getDeviceId: () => 'device'}))
jest.mock('./logger', () => ({logger: {debug: jest.fn()}}))
jest.mock('./storage', () => ({}))

it('round-trips topics on their own posts, including edits and older drafts', async () => {
  const draftSchema = app.bsky.draft.defs.draft
  const source = draftSchema.parse({
    $type: 'app.bsky.draft.defs#draft',
    posts: [
      {text: 'First post', topic: {value: 'Config2026'}},
      {text: 'An older draft post'},
      {text: 'Last post', topic: {value: 'Designsky'}},
    ],
  })
  const {posts} = await draftToComposerPosts(source, new Map())
  expect(posts.map(post => post.topic)).toEqual([
    {value: 'Config2026'},
    undefined,
    {value: 'Designsky'},
  ])

  const state: ComposerState = {
    thread: {
      posts,
      threadgate: [{type: 'everybody'}],
      postgate: {
        $type: 'app.bsky.feed.postgate',
        post: 'at://did:plc:alice/app.bsky.feed.post/3kpost',
        createdAt: toDatetimeString(new Date(0)),
      },
    },
    activePostIndex: 0,
    mutableNeedsFocusActive: false,
    isDirty: true,
  }
  const client = new Client('https://example.com')
  const clients = {appviewClient: client, chatClient: client}
  const {draft} = await composerStateToDraft(clients, state)
  const saved = draftSchema.parse(lexToJson(draft))
  expect(saved.posts.map(post => post.topic)).toEqual(
    source.posts.map(post => post.topic),
  )

  state.thread.posts[0] = {...posts[0], topic: undefined}
  state.thread.posts[2] = {...posts[2], topic: {value: 'Typography'}}
  const {draft: editedDraft} = await composerStateToDraft(clients, state)
  const editedPosts = draftSchema.parse(lexToJson(editedDraft)).posts
  expect(editedPosts[0]).not.toHaveProperty('topic')
  expect(editedPosts[1]).not.toHaveProperty('topic')
  expect(editedPosts[2].topic).toEqual({value: 'Typography'})
})
