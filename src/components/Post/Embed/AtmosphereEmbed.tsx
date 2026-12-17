import {
  mergeModUIResults,
  moderateViewExternal,
  ModerationDecision,
} from '@bsky/sdk/moderation'

import {moderateExternalView} from '#/lib/moderation/moderateExternalView'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {EventStopper} from '#/view/com/util/EventStopper'
import {atoms as a, web} from '#/alf'
import {
  type AtmosphereContent,
  getAssociatedProfile,
  getGalleryImage,
} from '#/components/atmosphere/content'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {Document} from '#/components/atmosphere/StandardSite/Document'
import {PublicationCard} from '#/components/atmosphere/StandardSite/PublicationCard'
import {withPostLinkThumb} from '#/components/atmosphere/StandardSite/utils'
import {ContentHider} from '#/components/moderation/ContentHider'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {type CommonProps} from './types'

type Content = Exclude<AtmosphereContent, {type: 'livestream'}>

/** Unsupported or unusable data leaves the existing external card in place. */
export function getAtmosphereEmbedContent({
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
export function AtmosphereEmbed({
  content,
  external,
  moderation,
  onOpen,
  style,
}: CommonProps & {
  content: Content
  external: app.bsky.embed.external.ViewExternal
}) {
  const opts = useModerationOpts()
  const decision = opts
    ? ModerationDecision.merge(
        moderateExternalView(content.view, opts),
        content.type === 'article' && content.view.publisher
          ? moderateExternalView(content.view.publisher, opts)
          : undefined,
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
        {content.type === 'article' ? (
          <Document view={content.view} onPressCallback={onOpen} />
        ) : content.type === 'publication' ? (
          <PublicationCard view={content.view} onPressCallback={onOpen} />
        ) : (
          <PhotoCard view={content.view} onPressCallback={onOpen} />
        )}
      </EventStopper>
    </ContentHider>
  )
}
