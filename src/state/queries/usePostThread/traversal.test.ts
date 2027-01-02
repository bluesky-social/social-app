import {type ModerationOpts} from '@bsky/sdk/moderation'
import {describe, expect, it, jest} from '@jest/globals'

import {sortAndAnnotateThreadItems} from '#/state/queries/usePostThread/traversal'
import {type ApiThreadItem} from '#/state/queries/usePostThread/types'

jest.mock('#/state/queries/usePostThread/views', () => {
  const threadPost = ({uri, depth, value}: ApiThreadItem) => ({
    type: 'threadPost',
    key: uri,
    uri,
    depth,
    value,
    isBlurred: false,
    ui: {},
  })
  return {threadPost}
})

const moderationOpts = {} as ModerationOpts

function uri(rkey: string) {
  return `at://did:plc:alice/app.bsky.feed.post/${rkey}` as const
}

function item(rkey: string, depth: number, parent?: string): ApiThreadItem {
  const ref = parent ? {uri: uri(parent), cid: 'bafy'} : undefined
  return {
    uri: uri(rkey),
    depth,
    value: {
      $type: 'app.bsky.unspecced.defs#threadItemPost',
      post: {
        uri: uri(rkey),
        author: {handle: 'alice.test'},
        replyCount: 1,
        record: {
          $type: 'app.bsky.feed.post',
          reply: ref && {parent: ref, root: ref},
        },
      },
      moreParents: false,
      moreReplies: 0,
      opThread: false,
    },
  } as unknown as ApiThreadItem
}

function render(thread: ApiThreadItem[]) {
  const {threadItems} = sortAndAnnotateThreadItems(thread, {
    threadgateHiddenReplies: new Set(),
    moderationOpts,
    view: 'tree',
  })
  return threadItems.map(i =>
    i.type === 'threadPost' ? [i.uri.split('/').pop(), i.depth] : [i.type],
  )
}

describe('sortAndAnnotateThreadItems', () => {
  it('keeps a normal thread intact', () => {
    expect(
      render([item('a', -1), item('b', 0, 'a'), item('c', 1, 'b')]),
    ).toEqual([
      ['a', -1],
      ['b', 0],
      ['c', 1],
    ])
  })

  it('renders a post that replies to itself only once', () => {
    expect(
      render([
        item('a', -2, 'a'),
        item('a', -1, 'a'),
        item('a', 0, 'a'),
        item('a', 1, 'a'),
        item('a', 2, 'a'),
      ]),
    ).toEqual([['a', 0]])
  })

  it('stops at the first repeat when two posts reply to each other', () => {
    expect(
      render([
        item('a', -2, 'b'),
        item('b', -1, 'a'),
        item('a', 0, 'b'),
        item('b', 1, 'a'),
        item('a', 2, 'b'),
      ]),
    ).toEqual([
      ['b', -1],
      ['a', 0],
    ])
  })

  it('keeps the other replies of a self-replying post', () => {
    expect(
      render([
        item('a', 0, 'a'),
        item('a', 1, 'a'),
        item('b', 2, 'a'),
        item('c', 1, 'a'),
      ]),
    ).toEqual([
      ['a', 0],
      ['c', 1],
    ])
  })
})
