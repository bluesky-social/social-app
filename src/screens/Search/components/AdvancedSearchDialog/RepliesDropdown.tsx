import {useLingui} from '@lingui/react/macro'

import {platform} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon,
  ChevronTopBottom_Stroke2_Corner0_Rounded as ChevronUpDownIcon,
} from '#/components/icons/Chevron'
import * as InlineMenu from '#/components/InlineMenu'
import {type RepliesFilter} from './utils'

export function RepliesDropdown({
  value,
  onChange,
}: {
  value: RepliesFilter
  onChange: (value: RepliesFilter) => void
}) {
  const {t: l} = useLingui()

  const options: {value: RepliesFilter; label: string}[] = [
    {value: 'all', label: l`No post filter`},
    {value: 'none', label: l`Only posts`},
    {value: 'only', label: l`Only replies`},
  ]
  const currentLabel =
    options.find(o => o.value === value)?.label ?? l`No post filter`

  return (
    <InlineMenu.Root>
      <InlineMenu.Trigger
        label={l`Include posts and/or replies (currently: ${currentLabel})`}>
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
