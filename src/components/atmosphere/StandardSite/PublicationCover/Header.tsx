import {View} from 'react-native'
import {moderateProfile} from '@bsky/sdk/moderation'
import {useLingui} from '@lingui/react/macro'

import {makeProfileLink} from '#/lib/routes/links'
import {sanitizeDisplayName} from '#/lib/strings/display-names'
import {sanitizeHandle} from '#/lib/strings/handles'
import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {PreviewableUserAvatar, UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, utils} from '#/alf'
import {
  useSubscriberDetails,
  useSubscriberProfiles,
} from '#/components/atmosphere/StandardSite/PublicationCard'
import {PublicationIcon} from '#/components/atmosphere/StandardSite/PublicationIcon'
import {useCardAuthorPress} from '#/components/atmosphere/useCardAuthorPress'
import {InlineLinkText} from '#/components/Link'
import {Text} from '#/components/Typography'
import {type app} from '#/lexicons'

type Profile = app.bsky.actor.defs.ProfileViewBasic

const MARK_SIZE = 32
const FACE_SIZE = 18
/** Where each subscriber's face sits, by how many there are. */
const FACE_LAYOUTS: Record<number, {x: number; y: number}[]> = {
  2: [
    {x: 0, y: 0},
    {x: 15, y: 0},
  ],
  3: [
    {x: 0, y: 0},
    {x: 18, y: 0},
    {x: 9, y: 15},
  ],
}

/**
 * The card's top row: who writes the publication, or its logo without an
 * author, and how many subscribe, with a few subscribers' faces in the corner.
 */
export function Header({
  view,
  author,
  color,
  subtleColor,
}: {
  view: app.bsky.embed.external.ViewArticlePublication
  author?: Profile
  color: string
  subtleColor: string
}) {
  const subscriberDetails = useSubscriberDetails(view)
  const subscribers = useSubscriberProfiles(view, 3)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <View testID="publicationCoverText" style={a.flex_1}>
        {author ? (
          <Author
            author={author}
            details={subscriberDetails}
            color={color}
            subtleColor={subtleColor}
          />
        ) : (
          <View style={[a.flex_row, a.align_center, a.gap_sm]}>
            {view.logo ? (
              <View testID="publicationCoverIcon">
                <PublicationIcon view={view} size={MARK_SIZE} />
              </View>
            ) : undefined}
            {subscriberDetails ? (
              <Text
                numberOfLines={1}
                style={[
                  a.flex_shrink,
                  a.text_sm,
                  a.leading_snug,
                  {color: subtleColor},
                ]}>
                {subscriberDetails}
              </Text>
            ) : undefined}
          </View>
        )}
      </View>
      {/* One face alone would read as a second avatar. */}
      {subscribers.length > 1 ? (
        <View
          testID="publicationCoverSubscribers"
          accessible={false}
          pointerEvents="none">
          <SubscriberFaces
            profiles={subscribers}
            borderColor={utils.alpha(color, 0.3)}
          />
        </View>
      ) : undefined}
    </View>
  )
}

/**
 * The publication's owner, opening their profile, then how many subscribe,
 * e.g. “Riley · 31 subscribers”.
 */
function Author({
  author,
  details,
  color,
  subtleColor,
}: {
  author: Profile
  /** Shown after the name. */
  details: string
  color: string
  subtleColor: string
}) {
  const {t: l} = useLingui()
  const onAuthorPress = useCardAuthorPress()
  const moderationOpts = useModerationOpts()
  const moderation = moderationOpts
    ? moderateProfile(author, moderationOpts)
    : undefined
  const handle = sanitizeHandle(author.handle, '@')
  const name = sanitizeDisplayName(
    author.displayName || sanitizeHandle(author.handle),
    moderation?.ui('displayName'),
  )

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm]}>
      <PreviewableUserAvatar
        type="user"
        size={MARK_SIZE}
        profile={author}
        moderation={moderation?.ui('avatar')}
        onBeforePress={() => onAuthorPress(author.did)}
      />
      <Text
        emoji
        numberOfLines={1}
        style={[
          a.flex_shrink,
          a.text_sm,
          a.leading_snug,
          {color: subtleColor},
        ]}>
        <InlineLinkText
          testID="publicationCoverAuthor"
          to={makeProfileLink(author)}
          onPress={() => onAuthorPress(author.did)}
          label={l`View profile of ${handle}`}
          accessibilityHint=""
          emoji
          style={[a.text_sm, a.font_semi_bold, a.leading_snug, {color}]}>
          {name}
        </InlineLinkText>
        {details ? ` · ${details}` : undefined}
      </Text>
    </View>
  )
}

/**
 * Two or three subscribers' faces, all one size, side by side or stacked in
 * a triangle. Each has a hairline so a dark avatar shows on a dark card.
 */
function SubscriberFaces({
  profiles,
  borderColor,
}: {
  profiles: Profile[]
  borderColor: string
}) {
  const moderationOpts = useModerationOpts()
  const layout = FACE_LAYOUTS[profiles.length] ?? FACE_LAYOUTS[3]
  /* The hairline sits outside each face. */
  const outer = FACE_SIZE + 2
  const last = layout[layout.length - 1]

  return (
    <View
      style={{
        width: Math.max(...layout.map(face => face.x)) + outer,
        height: last.y + outer,
      }}>
      {layout.map((face, i) => (
        <View
          key={profiles[i].did}
          style={[
            a.absolute,
            a.rounded_full,
            a.border,
            {left: face.x, top: face.y, borderColor},
          ]}>
          <UserAvatar
            type="user"
            size={FACE_SIZE}
            avatar={profiles[i].avatar}
            moderation={
              moderationOpts
                ? moderateProfile(profiles[i], moderationOpts).ui('avatar')
                : undefined
            }
            hideLiveBadge
            noBorder
          />
        </View>
      ))}
    </View>
  )
}
