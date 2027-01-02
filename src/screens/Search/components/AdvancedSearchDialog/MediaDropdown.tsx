import {useLingui} from '@lingui/react/macro'

import {platform} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon,
  ChevronTopBottom_Stroke2_Corner0_Rounded as ChevronUpDownIcon,
} from '#/components/icons/Chevron'
import * as InlineMenu from '#/components/InlineMenu'
import {type MediaFilter} from './utils'

export function MediaDropdown({
  value,
  onChange,
}: {
  value: MediaFilter
  onChange: (value: MediaFilter) => void
}) {
  const {t: l} = useLingui()

  const options: {value: MediaFilter; label: string}[] = [
    {value: 'all', label: l`No media filter`},
    {value: 'media', label: l`Only posts with media`},
    {value: 'video', label: l`Only posts with videos`},
  ]
  const currentLabel =
    options.find(o => o.value === value)?.label ?? l`No media filter`

  return (
    <InlineMenu.Root>
      <InlineMenu.Trigger
        label={l`Filter search by media (currently: ${currentLabel})`}>
        {({props}) => (
          <Button
            {...props}
            label={props.accessibilityLabel}
            size="small"
            color="secondary">
            <ButtonText>{currentLabel}</ButtonText>
            <ButtonIcon
              icon={platform({
                native: ChevronUpDownIcon,
                default: ChevronDownIcon,
              })}
            />
          </Button>
        )}
      </InlineMenu.Trigger>
      <InlineMenu.Outer>
        <InlineMenu.Item
          label={options[0].label}
          onPress={() => onChange(options[0].value)}>
          <InlineMenu.ItemText>{options[0].label}</InlineMenu.ItemText>
          <InlineMenu.ItemRadio selected={value === options[0].value} />
        </InlineMenu.Item>
        <InlineMenu.Divider />
        {options.slice(1).map(option => (
          <InlineMenu.Item
            key={option.value}
            label={option.label}
            onPress={() => onChange(option.value)}>
            <InlineMenu.ItemText>{option.label}</InlineMenu.ItemText>
            <InlineMenu.ItemRadio selected={value === option.value} />
          </InlineMenu.Item>
        ))}
      </InlineMenu.Outer>
    </InlineMenu.Root>
  )
}
