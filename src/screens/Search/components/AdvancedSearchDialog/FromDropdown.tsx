import {useLingui} from '@lingui/react/macro'

import {platform} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon,
  ChevronTopBottom_Stroke2_Corner0_Rounded as ChevronUpDownIcon,
} from '#/components/icons/Chevron'
import * as InlineMenu from '#/components/InlineMenu'
import {type FromFilter} from './utils'

export function FromDropdown({
  value,
  onChange,
}: {
  value: FromFilter
  onChange: (value: FromFilter) => void
}) {
  const {t: l} = useLingui()

  const options: {value: FromFilter; label: string}[] = [
    {value: 'anyone', label: l`No author filter`},
    {
      value: 'following',
      label: l({context: 'display posts made by', message: 'People I follow'}),
    },
    {value: 'me', label: l`Me`},
  ]
  const currentLabel =
    options.find(o => o.value === value)?.label ?? l`No author filter`

  return (
    <InlineMenu.Root>
      <InlineMenu.Trigger
        label={l`Filter by author (currently: ${currentLabel})`}>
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
