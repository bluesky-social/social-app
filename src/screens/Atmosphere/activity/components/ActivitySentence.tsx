import {Plural, Trans, useLingui} from '@lingui/react/macro'

import {makeActivityListLink} from '#/screens/Atmosphere/activity/links'
import {useAtmosphereMetricContext} from '#/screens/Atmosphere/metrics/context'
import {atoms as a, useTheme} from '#/alf'
import {ArrowRight_Stroke2_Corner0_Rounded as ArrowRightIcon} from '#/components/icons/Arrow'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {place, site, social} from '#/lexicons'
import {type ActivityCardRow} from '../rows'
import {isLive} from './LivestreamCard'

/**
 * The "<actor> <did something>" sentence. Each case is a full sentence so
 * translators never have to stitch fragments together. The app it happened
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
          <ContentCount row={row}>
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
            <Strong>
              <Plural value={others} one="# other" other="# others" />
            </Strong>{' '}
            recommended an article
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
            {actor} and{' '}
            <Strong>
              <Plural value={others} one="# other" other="# others" />
            </Strong>{' '}
            recommended an article
          </Trans>
        )
      }
      return count > 1 ? (
        <Trans>
          {actor} recommended{' '}
          <ContentCount row={row}>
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
            <Strong>
              <Plural value={others} one="# other" other="# others" />
            </Strong>{' '}
            subscribed to a publication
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
            {actor} and{' '}
            <Strong>
              <Plural value={others} one="# other" other="# others" />
            </Strong>{' '}
            subscribed to a publication
          </Trans>
        )
      }
      return count > 1 ? (
        <Trans>
          {actor} subscribed to{' '}
          <ContentCount row={row}>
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
          <ContentCount row={row}>
            <Plural value={count} one="# gallery" other="# galleries" />
          </ContentCount>
        </Trans>
      ) : (
        <Trans>{actor} posted a gallery</Trans>
      )

    case place.stream.livestream.$type:
      if (row.content.type === 'livestream' && isLive(row.content.view)) {
        return count > 1 ? (
          <Trans>
            {actor} is live ·{' '}
            <ContentCount row={row}>
              <Plural value={count} one="# livestream" other="# livestreams" />
            </ContentCount>
          </Trans>
        ) : (
          <Trans>{actor} is live</Trans>
        )
      }
      return count > 1 ? (
        <Trans>
          {actor} was live{' '}
          <ContentCount row={row}>
            <Plural value={count} one="# time" other="# times" />
          </ContentCount>
        </Trans>
      ) : (
        <Trans>{actor} was live</Trans>
      )
  }
}

/**
 * Opens the content in an actor group, not the people in a subject group. A
 * group shown as a list has its own link below it instead.
 */
function ContentCount({
  row,
  children,
}: {
  row: ActivityCardRow
  children: React.ReactNode
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const ax = useAnalytics()
  const metricContext = useAtmosphereMetricContext()
  const {subjectUris} = row

  if (row.grouping !== 'actorGroup' || !subjectUris?.length || row.groupItems) {
    return <Strong>{children}</Strong>
  }

  return (
    <InlineLinkText
      testID="activityGroupLink"
      to={makeActivityListLink(subjectUris)}
      label={l`View all activity`}
      onPress={() => {
        if (!metricContext) return
        ax.metric('atmosphere:activity:viewAll', {
          ...metricContext,
          subjectCount: subjectUris.length,
          collection: row.collection,
        })
      }}
      style={[a.text_sm, a.font_semi_bold, a.leading_snug, t.atoms.text]}>
      {children}
      {'\u00a0'}
      <ArrowRightIcon size="xs" fill={t.atoms.text.color} />
    </InlineLinkText>
  )
}

function Strong({children}: {children: React.ReactNode}) {
  return <Text style={a.font_semi_bold}>{children}</Text>
}
