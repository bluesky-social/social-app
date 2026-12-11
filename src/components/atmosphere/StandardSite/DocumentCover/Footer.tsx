import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {useSession} from '#/state/session'
import {atoms as a} from '#/alf'
import {ActionChips} from '#/components/atmosphere/ActionChips'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereShareMenu} from '#/components/atmosphere/AtmosphereShareMenu'
import {LikeButton} from '#/components/atmosphere/Likes/LikeButton'
import {isActorHidden} from '#/components/atmosphere/moderation'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {DocumentMenu} from '#/components/atmosphere/StandardSite/Document'
import {AvatarStack} from '#/components/AvatarStack'
import {PageText_Stroke2_Corner0_Rounded as ArticleIcon} from '#/components/icons/Page'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

/**
 * The card's last row: the app the article is on, or what it is, with the
 * faces of people who recommended it on the left, and its actions on the
 * right.
 */
export function Footer({
  view,
  author,
  recommenders,
  edgeToEdge,
  hideMenu,
  color,
  labelColor,
  cardColor,
}: {
  view: app.bsky.embed.external.ViewArticle
  author?: app.bsky.actor.defs.ProfileViewBasic
  /** Shown first among the recommenders' faces. */
  recommenders: app.bsky.actor.defs.ProfileViewBasic[]
  edgeToEdge: boolean
  hideMenu: boolean
  color: string
  labelColor: string
  /** What the footer sits on, for the ring around the recommenders' faces. */
  cardColor: string
}) {
  const provider = getAtmosphereProvider(
    view.providerId ?? view.publisher?.providerId,
  )

  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_sm,
        {marginTop: edgeToEdge ? 4 : 8},
      ]}>
      {/* The app it's on, or what it is, quieter than the title. */}
      <View style={[a.flex_1, a.flex_row, a.align_center]}>
        {provider ? (
          <AppName app={provider} color={labelColor}>
            {provider.name}
          </AppName>
        ) : (
          <View
            testID="documentCoverArticleLabel"
            style={[a.flex_row, a.align_center, a.gap_xs]}>
            <ArticleIcon size="sm" style={{color: labelColor}} />
            <Text style={[a.text_sm, a.font_semi_bold, {color: labelColor}]}>
              <Trans comment="Label in the corner of an article card when the app it was published on is not known.">
                Article
              </Trans>
            </Text>
          </View>
        )}
        <Recommenders
          view={view}
          leading={recommenders}
          ringColor={cardColor}
        />
      </View>
      <ActionChips color={color}>
        <LikeButton
          view={view}
          kind="recommend"
          testID="documentCoverRecommend"
        />
        <AtmosphereShareMenu item={view} />
        {!hideMenu && <DocumentMenu view={view} author={author} transparent />}
      </ActionChips>
    </View>
  )
}

/**
 * Up to three faces of people who recommended the article, beside the label
 * in the footer: the ones passed in first, then people the viewer follows,
 * then anyone the view previews. Leaves out the viewer and moderated actors.
 */
function Recommenders({
  view,
  leading,
  ringColor,
}: {
  view: app.bsky.embed.external.ViewArticle
  leading: app.bsky.actor.defs.ProfileViewBasic[]
  ringColor: string
}) {
  const moderationOpts = useModerationOpts()
  const {currentAccount} = useSession()
  if (!moderationOpts) return null

  const seen = new Set<string>()
  const profiles = [
    ...leading,
    ...(view.viewer?.knownLikers ?? []),
    ...(view.likers ?? []),
  ]
    .filter(profile => {
      if (
        profile.did === currentAccount?.did ||
        seen.has(profile.did) ||
        isActorHidden(profile, moderationOpts)
      ) {
        return false
      }
      seen.add(profile.did)
      return true
    })
    .slice(0, 3)
  if (!profiles.length) return null

  return (
    <View
      testID="documentCoverRecommenders"
      accessible={false}
      pointerEvents="none"
      style={a.ml_sm}>
      <AvatarStack
        profiles={profiles}
        size={20}
        overlap={6}
        backgroundColor={ringColor}
      />
    </View>
  )
}
