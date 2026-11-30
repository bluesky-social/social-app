import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import * as Menu from '#/components/Menu'
import {Text} from '#/components/Typography'
import {type EditPostState} from './useEditPostState'
import {formatTimeRemaining} from './util'

export {EditBig_Stroke2_Corner0_Rounded as EditPostIcon} from '#/components/icons/EditBig'

/**
 * Accessibility label for the post menu's "Edit post" item.
 */
export function useEditPostMenuItemLabel(state: EditPostState) {
  const {t: l} = useLingui()
  if (state.status === 'accountTooNew') {
    return getAccountTooNewMessage(state.daysLeft)
  }
  if (state.status === 'available') {
    return l`Edit post, ${formatTimeRemaining(state.timeRemaining)} left`
  }
  return l`Edit post`
}

/**
 * Text of the post menu's "Edit post" item: the time left to edit, or how
 * long until a new account can edit. It has to go inside a `Menu.Item` that's
 * a direct child of `Menu.Group`, which drops any other component on native.
 */
export function EditPostMenuItemText({state}: {state: EditPostState}) {
  const t = useTheme()

  if (state.status === 'accountTooNew') {
    return (
      <Menu.ItemText>{getAccountTooNewMessage(state.daysLeft)}</Menu.ItemText>
    )
  }

  if (state.status !== 'available') {
    return (
      <Menu.ItemText>
        <Trans>Edit post</Trans>
      </Menu.ItemText>
    )
  }

  // Siblings rather than nested text, so the menu item's gap spaces them.
  return (
    <>
      <Menu.ItemText style={[a.flex_0]}>
        <Trans>Edit post</Trans>
      </Menu.ItemText>
      <Text
        numberOfLines={1}
        style={[
          a.flex_1,
          a.text_md,
          a.font_normal,
          t.atoms.text_contrast_medium,
          {fontVariant: ['tabular-nums']},
        ]}>
        {formatTimeRemaining(state.timeRemaining)}
      </Text>
    </>
  )
}

function getAccountTooNewMessage(daysLeft: number) {
  return plural(daysLeft, {
    one: 'You can edit posts in # day',
    other: 'You can edit posts in # days',
  })
}
