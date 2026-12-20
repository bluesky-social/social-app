import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {makeActivityListLink} from '#/screens/Atmosphere/ActivityTab/data/links'
import {type ActivityCardRow} from '#/screens/Atmosphere/ActivityTab/data/rows'
import {atoms as a, useTheme} from '#/alf'
import {useAtmosphereMetricContext} from '#/components/atmosphere/metrics/context'
import {InlineLinkText} from '#/components/Link'
import {useAnalytics} from '#/analytics'
import {place, site, social} from '#/lexicons'

/**
 * The "<actor> <did something>" sentence. Each case is a full sentence so
 * translators never have to stitch fragments together. Only the names stand
 * out; the rest inherits the surrounding medium-contrast text. The app it happened
 * on is shown with the time, not here.
 */
export function ActivitySentence({
  row,
  position,
  actor,
  secondActor,
}: {
  row: ActivityCardRow
  /** The row's position in its list. */
  position: number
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
          <ContentCount row={row} position={position}>
            <Plural value={count} one="# article" other="# articles" />
          </ContentCount>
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
          <ContentCount row={row} position={position}>
            <Plural value={count} one="# article" other="# articles" />
          </ContentCount>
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
          <ContentCount row={row} position={position}>
            <Plural value={count} one="# publication" other="# publications" />
          </ContentCount>
        </Trans>
      ) : (
        <Trans>{actor} subscribed to a publication</Trans>
      )

    case social.grain.gallery.$type:
      return count > 1 ? (
        <Trans>
          {actor} posted{' '}
          <ContentCount row={row} position={position}>
            <Plural value={count} one="# gallery" other="# galleries" />
          </ContentCount>
        </Trans>
      ) : (
        <Trans>{actor} posted a gallery</Trans>
      )

    // Livestreams only show in the live now row, never as activity.
    case place.stream.livestream.$type:
      return null
  }
}

/**
 * Links the content count in an actor group of more than one subject, e.g.
 * "8 articles", to every subject, the lead included.
 */
function ContentCount({
  row,
  position,
  children,
}: {
  row: ActivityCardRow
  position: number
  children: React.ReactNode
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const {subjectUris} = row

  if (row.grouping !== 'actorGroup' || !subjectUris || subjectUris.length < 2) {
    return children
  }

  return (
    <InlineLinkText
      testID="activityGroupLink"
      to={makeActivityListLink(subjectUris)}
      label={l`View all activity`}
      onPress={() => {
        if (!metricContext) return
        ax.metric('atmosphere:activity:group:viewAll', {
          ...metricContext,
          subjectCount: subjectUris.length,
          position,
          activityCollection: row.collection,
          source: 'sentence',
        })
      }}
      style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
      {children}
    </InlineLinkText>
  )
}
