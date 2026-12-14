import {type StyleProp, View, type ViewStyle} from 'react-native'
import {plural} from '@lingui/core/macro'
import {useLingui} from '@lingui/react/macro'

import {formatCount} from '#/view/com/util/numeric/format'
import {web} from '#/alf'
import {
  ACTION_PILL_HIT_SLOP,
  ActionPill,
} from '#/components/atmosphere/ActionPill'
import {type AtmosphereFirstActionSubject} from '#/components/atmosphere/Dialogs/AtmosphereFirstActionWelcomeDialog'
import {useAtmosphereLike} from '#/components/atmosphere/Likes/useAtmosphereLike'
import {useKnownLikers} from '#/components/atmosphere/Likes/useKnownLikers'
import {Button} from '#/components/Button'
import {HoverTooltip} from '#/components/HoverTooltip'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {
  Heart2_Filled_Stroke2_Corner0_Rounded as HeartFilledIcon,
  Heart2_Stroke2_Corner0_Rounded as HeartIcon,
} from '#/components/icons/Heart2'
import {
  Sparkle_Stroke2_Corner0_Rounded as SparkleIcon,
  Sparkle_Stroke2_Corner0_Rounded_Filled as SparkleFilledIcon,
} from '#/components/icons/Sparkle'
import {type app} from '#/lexicons'

/** Eases in gently and settles softly, like something with a little weight. */
const NATURAL_EASING = 'cubic-bezier(0.4, 0, 0.2, 1)'

type Icon = React.ComponentType<SVGIconProps>
type Profile = app.bsky.actor.defs.ProfileViewBasic

/** Subscribing has its own button, on publication cards. */
type LikeButtonSubject = Exclude<
  AtmosphereFirstActionSubject,
  {kind: 'subscribe'}
>
type LikeButtonKind = LikeButtonSubject['kind']

const KINDS: Record<
  LikeButtonKind,
  {
    icon: Icon
    /** Once liked. */
    activeIcon: Icon
    /** Web only, and left out when the user prefers reduced motion. */
    iconMotion: {rest: StyleProp<ViewStyle>; hovered: StyleProp<ViewStyle>}
  }
> = {
  favorite: {
    icon: HeartIcon,
    activeIcon: HeartFilledIcon,
    // A subtle zoom in on hover, and back out after.
    iconMotion: {
      rest: web({
        transitionProperty: 'transform',
        transitionDuration: '200ms',
        transitionTimingFunction: NATURAL_EASING,
      }),
      hovered: {transform: [{scale: 1.15}]},
    },
  },
  recommend: {
    icon: SparkleIcon,
    activeIcon: SparkleFilledIcon,
    /*
     * One full turn on hover. Only the hovered state transitions, so leaving
     * snaps back to 0deg, which looks the same as 360deg, instead of
     * unwinding.
     */
    iconMotion: {
      rest: undefined,
      hovered: web({
        transform: [{rotate: '360deg'}],
        transitionProperty: 'transform',
        transitionDuration: '600ms',
        transitionTimingFunction: NATURAL_EASING,
      }),
    },
  },
}

/**
 * The icon, count and known likers' faces that favorite a gallery or recommend
 * an article, or undo it. Read-only when the view has no record to like.
 */
export function LikeButton({
  testID,
  leadingProfiles,
  ...subject
}: LikeButtonSubject & {
  testID?: string
  /**
   * Already moderated, shown ahead of the view's known likers, e.g. related
   * activity from the same stretch of timeline.
   */
  leadingProfiles?: Profile[]
}) {
  const {t: l, i18n} = useLingui()
  const {kind, view} = subject
  const {canLike, isLiked, likeCount, toggle} = useAtmosphereLike(
    view,
    kind,
    'card',
    {subject},
  )
  const knownLikers = useKnownLikers(view, leadingProfiles)

  const count = formatCount(i18n, likeCount)
  const shownCount = likeCount > 0 ? count : undefined
  let countLabel: string
  let action: string
  let tooltip: string
  switch (kind) {
    case 'favorite':
      tooltip = l({
        message: 'Favorite',
        context: 'tooltip',
        comment:
          'Tooltip shown when hovering the heart button on a photo gallery. Favoriting is like liking a post. Keep it short; it names the action, not its state.',
      })
      countLabel = l({
        message: plural(likeCount, {
          one: `${count} favorite`,
          other: `${count} favorites`,
        }),
        comment:
          'Number of people who favorited (liked) a photo gallery, read out by screen readers. {count} is already formatted.',
      })
      action = isLiked
        ? l({
            message: 'Remove your favorite',
            comment:
              'Accessibility label for a button that unfavorites (unlikes) a photo gallery',
          })
        : l({
            message: 'Favorite',
            comment: 'Button that favorites (likes) a photo gallery',
          })
      break
    case 'recommend':
      tooltip = l({
        message: 'Recommend',
        context: 'tooltip',
        comment:
          'Tooltip shown when hovering the sparkle button on an article. Recommending is like liking a post. Keep it short; it names the action, not its state.',
      })
      countLabel = l({
        message: plural(likeCount, {
          one: `${count} recommendation`,
          other: `${count} recommendations`,
        }),
        comment:
          'Number of people who recommended (liked) an article, read out by screen readers. {count} is already formatted.',
      })
      action = isLiked
        ? l`Remove your recommendation`
        : l({
            message: 'Recommend',
            comment: 'Button that recommends (likes) an article',
          })
      break
  }

  if (!canLike) {
    return (
      <View accessible accessibilityLabel={countLabel} accessibilityHint="">
        <LikePill
          kind={kind}
          liked={isLiked}
          count={shownCount}
          profiles={knownLikers}
        />
      </View>
    )
  }

  return (
    <HoverTooltip label={tooltip} color="primary">
      <Button
        testID={testID}
        label={l({
          message: `${action}, ${countLabel}`,
          comment:
            'Accessibility label for a like button, e.g. “Favorite, 3 favorites” or “Recommend, 3 recommendations”. Both parts are already translated.',
        })}
        hitSlop={ACTION_PILL_HIT_SLOP}
        onPress={toggle}
        style={{marginLeft: -3}}>
        {({hovered, focused, pressed}) => (
          <LikePill
            kind={kind}
            liked={isLiked}
            count={shownCount}
            profiles={knownLikers}
            hovered={hovered || focused || pressed}
          />
        )}
      </Button>
    </HoverTooltip>
  )
}

/** The icon, count and known likers, blue once liked. */
function LikePill({
  kind,
  liked,
  count,
  profiles,
  hovered = false,
}: {
  kind: LikeButtonKind
  liked: boolean
  /** Formatted, or undefined to show the icon alone. */
  count?: string
  profiles: Profile[]
  /** Hovered, focused or pressed. */
  hovered?: boolean
}) {
  const config = KINDS[kind]

  return (
    <ActionPill
      icon={liked ? config.activeIcon : config.icon}
      count={count}
      profiles={profiles}
      active={liked}
      hovered={hovered}
      iconStyle={web([
        config.iconMotion.rest,
        hovered && config.iconMotion.hovered,
      ])}
    />
  )
}
