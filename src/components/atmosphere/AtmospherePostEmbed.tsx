import {
  mergeModUIResults,
  moderateViewExternal,
  ModerationDecision,
} from '@bsky/sdk/moderation'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {EventStopper} from '#/view/com/util/EventStopper'
import {atoms as a, web} from '#/alf'
import {
  type AtmosphereContent,
  getAssociatedProfile,
  getGalleryImage,
} from '#/components/atmosphere/content'
import {getContentMetricContextProps} from '#/components/atmosphere/metrics/content'
import {
  AtmosphereContentItem,
  AtmosphereMetricsScope,
  useLogContentPress,
} from '#/components/atmosphere/metrics/context'
import {moderateAtmosphereContent} from '#/components/atmosphere/moderation'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {Document} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'
import {withPostLinkThumb} from '#/components/atmosphere/standardSite/utils'
import {ContentHider} from '#/components/moderation/ContentHider'
import {type CommonProps} from '#/components/Post/Embed/types'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'

type Content = Exclude<AtmosphereContent, {type: 'livestream'}>

/** Unsupported or unusable data leaves the existing external card in place. */
export function getAtmospherePostEmbedContent({
  data,
  external: link,
}: app.bsky.embed.external.View): Content | undefined {
  const external = app.bsky.embed.external
  if (
    bsky.isType(external.viewArticle, data) &&
    bsky.matches(external.viewArticle, data)
  ) {
    /*
     * The post's moderation already covers its link card thumbnail, so a
     * borrowed image needs nothing extra.
     */
    return {type: 'article', view: withPostLinkThumb(data, link)}
  }
  if (
    bsky.isType(external.viewArticlePublication, data) &&
    bsky.matches(external.viewArticlePublication, data)
  ) {
    return {type: 'publication', view: data}
  }
  if (
    bsky.isType(external.viewGallery, data) &&
    bsky.matches(external.viewGallery, data) &&
    getGalleryImage(data) &&
    getAssociatedProfile(data.associatedProfiles)
  ) {
    return {type: 'gallery', view: data}
  }
}

/** Hydrated cards share post moderation as well as their own and publisher's. */
export function AtmospherePostEmbed({
  content,
  external,
  moderation,
  onOpen,
  post,
  feedDescriptor,
  style,
}: CommonProps & {
  content: Content
  external: app.bsky.embed.external.ViewExternal
}) {
  const opts = useModerationOpts()
  const decision = opts
    ? ModerationDecision.merge(
        moderateAtmosphereContent(content, opts),
        external.labels?.length
          ? moderateViewExternal(external, opts)
          : undefined,
      )
    : undefined
  const modui = mergeModUIResults(
    moderation?.ui('contentMedia'),
    decision?.ui('contentList'),
    decision?.ui('contentMedia'),
  )

  return (
    <ContentHider modui={modui} activeStyle={[a.mt_sm]}>
      {/*
       * Only parts of the card are interactive, so keep presses on the rest
       * of it from opening the parent post.
       */}
      <EventStopper
        onKeyDown={false}
        style={[a.mt_sm, web({cursor: 'default'}), style]}>
        {post ? (
          /*
           * Attributes the card's presses, actions and menus to the post. Post
           * embeds don't log impressions, so the scope is never active.
           */
          <AtmosphereMetricsScope surface="postEmbed" isActive={false}>
            <AtmosphereContentItem
              item={getContentMetricContextProps(content.type, content.view, {
                position: 0,
                postUri: post.uri,
                feedDescriptor,
              })}>
              <Card content={content} onOpen={onOpen} />
            </AtmosphereContentItem>
          </AtmosphereMetricsScope>
        ) : (
          <Card content={content} onOpen={onOpen} />
        )}
      </EventStopper>
    </ContentHider>
  )
}

/** Logs presses when rendered in an `AtmosphereContentItem`. */
function Card({content, onOpen}: {content: Content; onOpen?: () => void}) {
  const logPress = useLogContentPress()
  const onPress = () => {
    logPress()
    onOpen?.()
  }
  return content.type === 'article' ? (
    <Document view={content.view} onPressCallback={onPress} />
  ) : content.type === 'publication' ? (
    <PublicationCard view={content.view} onPressCallback={onPress} />
  ) : (
    <PhotoCard view={content.view} onPressCallback={onPress} />
  )
}
