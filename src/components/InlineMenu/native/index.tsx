import {useImperativeHandle} from 'react'
import {nativeNanoSymbol} from 'react-native-nano-icons/symbols'
import {
  Button,
  Group,
  Host,
  Image,
  Label,
  Menu,
  RNHostView,
  Section,
  Toggle,
} from '@expo/ui/swift-ui'
import {
  accessibilityIdentifier,
  buttonStyle,
  disabled as disabledModifier,
  menuIndicator,
  menuStyle,
  onAppear,
} from '@expo/ui/swift-ui/modifiers'

import {useTheme} from '#/alf'
import {
  type NativeItemProps,
  type NativeRootProps,
  type NativeSectionProps,
} from '#/components/InlineMenu/types'
import {IS_DEV} from '#/env'

/**
 * Hosts the trigger as the label of a SwiftUI `Menu`, which opens the menu
 * itself when the label is tapped.
 */
export function NativeRoot({
  control,
  trigger,
  onOpen,
  children,
}: NativeRootProps) {
  const t = useTheme()

  useImperativeHandle(
    control.ref,
    () => ({
      open() {
        if (IS_DEV) {
          console.warn('Inline menus cannot be opened programmatically on iOS')
        }
      },
      // The menu dismisses itself when an item is selected.
      close(cb) {
        cb?.()
      },
    }),
    [],
  )

  return (
    <Host matchContents colorScheme={t.scheme} ignoreSafeArea="all">
      <Menu
        /*
         * The trigger stays the accessible element. Pressables don't handle
         * VoiceOver activation themselves, so it falls back to a synthesized
         * tap, which opens the menu like a real one.
         */
        label={<RNHostView matchContents>{trigger}</RNHostView>}
        modifiers={[
          // Keeps the trigger as-is, rather than a styled button on Catalyst.
          menuStyle('button'),
          buttonStyle('plain'),
          menuIndicator('hidden'),
        ]}>
        {/*
         * SwiftUI builds the menu's content the first time the menu opens and
         * keeps it, so this only runs on the first open. Nothing in SwiftUI
         * reports later opens: a tap gesture never fires, and re-keying the
         * content makes it appear again straight away, in a loop.
         */}
        <Group modifiers={[onAppear(() => onOpen?.())]}>{children}</Group>
      </Menu>
    </Host>
  )
}

/**
 * A group of items. iOS separates sections itself, so `divider` is ignored.
 */
export function NativeSection({title, children}: NativeSectionProps) {
  return <Section title={title}>{children}</Section>
}

/**
 * A menu row. Radio items are toggles, which iOS draws with a checkmark.
 */
export function NativeItem({
  title,
  glyph,
  image,
  selected,
  destructive,
  disabled,
  testID,
  onPress,
}: NativeItemProps) {
  const symbol = glyph ? nativeNanoSymbol(glyph) : undefined
  /*
   * `systemImage` only finds Apple's symbols. Nano's symbols and item images
   * are in the asset catalog, which needs `Image(_:)`, so pass a custom label.
   */
  const assetName =
    image?.iosAssetName ??
    (symbol?.type === 'sfSymbol' ? symbol.name : undefined)
  const customLabel = assetName ? (
    <Label title={title} icon={<Image assetName={assetName} />} />
  ) : undefined
  const modifiers = [
    ...(disabled ? [disabledModifier(true)] : []),
    ...(testID ? [accessibilityIdentifier(testID)] : []),
  ]

  if (selected !== undefined) {
    return (
      <Toggle
        isOn={selected}
        onIsOnChange={() => onPress()}
        label={customLabel ? undefined : title}
        modifiers={modifiers}>
        {customLabel}
      </Toggle>
    )
  }

  return (
    <Button
      role={destructive ? 'destructive' : undefined}
      onPress={onPress}
      label={customLabel ? undefined : title}
      modifiers={modifiers}>
      {customLabel}
    </Button>
  )
}
