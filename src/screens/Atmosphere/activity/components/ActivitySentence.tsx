import {Plural, Trans} from '@lingui/react/macro'

import {place, site, social} from '#/lexicons'
import {type ActivityCardRow} from '../rows'
import {isLive} from './LivestreamCard'

/**
 * The "<actor> <did something>" sentence. Each case is a full sentence so
 * translators never have to stitch fragments together. Only the names stand
 * out; the rest inherits the surrounding medium-contrast text. The app it happened
 * on is shown with the time, not here.
 */
export function ActivitySentence({
  row,
  actor,
  secondActor,
}: {
  row: ActivityCardRow
  /** The rendered actor name, linked to their profile. */
  actor: React.ReactNode
  /** A second actor to name in a subject group, rendered like `actor`. */
  secondActor?: React.ReactNode
}) {
  const count = row.activityCount
  /** Actors counted rather than named. */
  const others = row.otherActorCount - (secondActor ? 1 : 0)

  switch (row.collection) {
    case site.standard.document.$type:
      return count > 1 ? (
        <Trans>
          {actor} published{' '}
          <Plural value={count} one="# article" other="# articles" />
        </Trans>
      ) : (
        <Trans>{actor} published an article</Trans>
      )

    case site.standard.graph.recommend.$type:
      if (secondActor) {
        return others > 0 ? (
          <Trans comment='Two people and a count of others recommended an article, e.g. "Eric, Dan, and 2 others recommended an article". {actor} and {secondActor} are names.'>
            {actor}, {secondActor}, and{' '}
            <Plural value={others} one="# other" other="# others" /> recommended
            an article
          </Trans>
        ) : (
          <Trans comment='Two people recommended an article, e.g. "Eric and Dan recommended an article". {actor} and {secondActor} are names.'>
            {actor} and {secondActor} recommended an article
          </Trans>
        )
      }
      if (others > 0) {
        return (
          <Trans>
            {actor} and <Plural value={others} one="# other" other="# others" />{' '}
            recommended an article
          </Trans>
        )
      }
      return count > 1 ? (
        <Trans>
          {actor} recommended{' '}
          <Plural value={count} one="# article" other="# articles" />
        </Trans>
      ) : (
        <Trans>{actor} recommended an article</Trans>
      )

    case site.standard.graph.subscription.$type:
      if (secondActor) {
        return others > 0 ? (
          <Trans comment='Two people and a count of others subscribed to a publication, e.g. "Eric, Dan, and 2 others subscribed to a publication". {actor} and {secondActor} are names.'>
            {actor}, {secondActor}, and{' '}
            <Plural value={others} one="# other" other="# others" /> subscribed
            to a publication
          </Trans>
        ) : (
          <Trans comment='Two people subscribed to a publication, e.g. "Eric and Dan subscribed to a publication". {actor} and {secondActor} are names.'>
            {actor} and {secondActor} subscribed to a publication
          </Trans>
        )
      }
      if (others > 0) {
        return (
          <Trans>
            {actor} and <Plural value={others} one="# other" other="# others" />{' '}
            subscribed to a publication
          </Trans>
        )
      }
      return count > 1 ? (
        <Trans>
          {actor} subscribed to{' '}
          <Plural value={count} one="# publication" other="# publications" />
        </Trans>
      ) : (
        <Trans>{actor} subscribed to a publication</Trans>
      )

    case social.grain.gallery.$type:
      return count > 1 ? (
        <Trans>
          {actor} posted{' '}
          <Plural value={count} one="# gallery" other="# galleries" />
        </Trans>
      ) : (
        <Trans>{actor} posted a gallery</Trans>
      )

    case place.stream.livestream.$type:
      if (row.content.type === 'livestream' && isLive(row.content.view)) {
        return count > 1 ? (
          <Trans>
            {actor} is live ·{' '}
            <Plural value={count} one="# livestream" other="# livestreams" />
          </Trans>
        ) : (
          <Trans>{actor} is live</Trans>
        )
      }
      return count > 1 ? (
        <Trans>
          {actor} was live <Plural value={count} one="# time" other="# times" />
        </Trans>
      ) : (
        <Trans>{actor} was live</Trans>
      )
  }
}
