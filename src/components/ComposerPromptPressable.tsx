import {useState} from 'react'
import {Pressable, type StyleProp, type ViewStyle} from 'react-native'

import {atoms as a, web} from '#/alf'
import {SubtleHover} from '#/components/SubtleHover'
import {IS_NATIVE} from '#/env'

export function ComposerPromptPressable({
  accessibilityLabel,
  accessibilityHint,
  // On web, prompts containing media buttons need a non-button root.
  accessibilityRole = IS_NATIVE ? 'button' : undefined,
  children,
  onPress,
  style,
  testID,
}: {
  accessibilityLabel: string
  accessibilityHint?: string
  accessibilityRole?: 'button'
  children: React.ReactNode
  onPress: () => void
  style?: StyleProp<ViewStyle>
  testID?: string
}) {
  const [hover, setHover] = useState(false)

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityRole={accessibilityRole}
      onPress={onPress}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      style={({pressed}) => [
        a.relative,
        a.flex_row,
        style,
        web({cursor: 'pointer'}),
        pressed && web({outline: 'none'}),
      ]}
      testID={testID}>
      <SubtleHover hover={hover} />
      {children}
    </Pressable>
  )
}
