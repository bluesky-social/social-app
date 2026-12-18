import {useLingui} from '@lingui/react/macro'

import {
  toSubscribableView,
  useAtmosphereLike,
} from '#/components/atmosphere/LikeButton/useAtmosphereLike'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import {type app} from '#/lexicons'

/**
 * What a card menu needs to subscribe to or unsubscribe from a publication.
 * Undefined without a publication, or when the viewer's subscription state is
 * unknown. A hook rather than a component, since native menu groups only
 * render direct `Menu.Item` children.
 */
export function usePublicationSubscribeMenuItem(
  publication?: app.bsky.embed.external.ViewArticlePublication,
) {
  const {t: l} = useLingui()
  const {canLike, isLiked, toggle} = useAtmosphereLike(
    publication ? toSubscribableView(publication) : {},
    'subscribe',
    'cardMenu',
    {subject: publication && {kind: 'subscribe', view: publication}},
  )
  if (!publication || !canLike) return undefined

  const title = publication.title.trim()
  let label: string
  if (isLiked) {
    label = title
      ? l({
          message: `Unsubscribe from ${title}`,
          comment: 'Menu item. {title} is the name of a publication.',
        })
      : l`Unsubscribe from publication`
  } else {
    label = title
      ? l({
          message: `Subscribe to ${title}`,
          comment: 'Menu item. {title} is the name of a publication.',
        })
      : l`Subscribe to publication`
  }

  return {label, icon: isLiked ? XIcon : PlusIcon, onPress: toggle}
}
