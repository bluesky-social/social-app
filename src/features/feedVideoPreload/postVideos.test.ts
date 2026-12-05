import {type ModerationDecision} from '@bsky/sdk/moderation'

import {type app} from '#/lexicons'
import {getPostVideos, type ModerateQuote} from './postVideos'

type Context = 'contentList' | 'contentMedia'
type Cause = {type: string}

/** A moderation decision that blurs the given contexts. */
function decision(
  blurs: Partial<Record<Context, Cause>> = {},
  filters: Partial<Record<Context, Cause>> = {},
): ModerationDecision {
  return {
    ui: (context: Context) => {
      const blur = blurs[context]
      const filter = filters[context]
      return {
        blur: !!blur,
        blurs: blur ? [blur] : [],
        filter: !!filter,
        filters: filter ? [filter] : [],
      }
    },
  } as unknown as ModerationDecision
}

function videoView(playlist: string) {
  return {
    $type: 'app.bsky.embed.video#view',
    cid: 'cid',
    playlist,
  }
}

function quoteView(embed: unknown, uri = 'at://quote') {
  return {
    $type: 'app.bsky.embed.record#viewRecord',
    uri,
    cid: 'cid',
    author: {did: 'did:plc:quote', handle: 'quote.test'},
    value: {},
    indexedAt: '',
    embeds: embed ? [embed] : undefined,
  }
}

function recordView(record: unknown) {
  return {$type: 'app.bsky.embed.record#view', record}
}

function recordWithMediaView(media: unknown, record: unknown) {
  return {
    $type: 'app.bsky.embed.recordWithMedia#view',
    media,
    record: recordView(record),
  }
}

function post(embed?: unknown) {
  return {embed} as unknown as app.bsky.feed.defs.PostView
}

const visibleQuote: ModerateQuote = () => decision()

describe('getPostVideos', () => {
  it('returns the post’s own video', () => {
    expect(
      getPostVideos(post(videoView('own')), decision(), visibleQuote),
    ).toEqual(['own'])
  })

  it('returns nothing for posts without videos', () => {
    expect(getPostVideos(post(), decision(), visibleQuote)).toEqual([])
    expect(
      getPostVideos(
        post({$type: 'app.bsky.embed.images#view', images: []}),
        decision(),
        visibleQuote,
      ),
    ).toEqual([])
  })

  it('returns the post’s own video before the quoted post’s', () => {
    expect(
      getPostVideos(
        post(
          recordWithMediaView(videoView('own'), quoteView(videoView('quoted'))),
        ),
        decision(),
        visibleQuote,
      ),
    ).toEqual(['own', 'quoted'])
  })

  it('returns a quoted post’s video, including its media alongside its own quote', () => {
    expect(
      getPostVideos(
        post(recordView(quoteView(videoView('quoted')))),
        decision(),
        visibleQuote,
      ),
    ).toEqual(['quoted'])
    expect(
      getPostVideos(
        post(
          recordView(
            quoteView(
              recordWithMediaView(
                videoView('quoted'),
                quoteView(videoView('nested')),
              ),
            ),
          ),
        ),
        decision(),
        visibleQuote,
      ),
    ).toEqual(['quoted'])
  })

  it('skips the post’s own video when its media is blurred', () => {
    expect(
      getPostVideos(
        post(
          recordWithMediaView(videoView('own'), quoteView(videoView('quoted'))),
        ),
        decision({contentMedia: {type: 'label'}}),
        visibleQuote,
      ),
    ).toEqual(['quoted'])
  })

  it('skips everything when the whole post is hidden, unless it’s just a mute', () => {
    const embed = recordWithMediaView(
      videoView('own'),
      quoteView(videoView('quoted')),
    )
    expect(
      getPostVideos(
        post(embed),
        decision({contentList: {type: 'label'}}),
        visibleQuote,
      ),
    ).toEqual([])
    expect(
      getPostVideos(
        post(embed),
        decision(
          {contentList: {type: 'muted'}},
          {contentList: {type: 'muted'}},
        ),
        visibleQuote,
      ),
    ).toEqual(['own', 'quoted'])
  })

  it('skips the quoted video when the quote is hidden or its media blurred', () => {
    const embed = recordWithMediaView(
      videoView('own'),
      quoteView(videoView('quoted')),
    )
    expect(
      getPostVideos(post(embed), decision(), () =>
        decision({contentList: {type: 'label'}}),
      ),
    ).toEqual(['own'])
    expect(
      getPostVideos(post(embed), decision(), () =>
        decision({contentMedia: {type: 'label'}}),
      ),
    ).toEqual(['own'])
  })

  it('keeps the quoted video when there is no decision for the quote', () => {
    expect(
      getPostVideos(
        post(recordView(quoteView(videoView('quoted')))),
        decision(),
        () => undefined,
      ),
    ).toEqual(['quoted'])
  })
})
