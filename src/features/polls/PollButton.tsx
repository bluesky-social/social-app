import {useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme} from '#/alf'
import {Button} from '#/components/Button'
import {Poll_Stroke2_Corner2_Rounded as PollIcon} from '#/components/icons/Poll'

/**
 * Composer toolbar button that adds a poll to the active post.
 */
export function PollButton({
  onPress,
  disabled = false,
}: {
  onPress: () => void
  disabled?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  return (
    <Button
      testID="addPollBtn"
      onPress={onPress}
      label={l({
        message: 'Add poll',
        comment: 'Button in the post composer toolbar that adds a poll',
      })}
      accessibilityHint={l`Adds a poll below your post text`}
      style={a.p_sm}
      variant="ghost"
      shape="round"
      color="primary"
      disabled={disabled}>
      <PollIcon size="lg" style={disabled && t.atoms.text_contrast_low} />
    </Button>
  )
}
