import {View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, platform, useTheme} from '#/alf'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {
  ChevronBottom_Stroke2_Corner0_Rounded as ChevronDownIcon,
  ChevronTopBottom_Stroke2_Corner0_Rounded as ChevronUpDownIcon,
} from '#/components/icons/Chevron'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import * as InlineMenu from '#/components/InlineMenu'
import {AutocompleteInput} from './AutocompleteInput'
import {ClearableInput} from './ClearableInput'
import {useFilterFieldLabels} from './hooks'
import {type AdvancedFilter, FILTER_FIELDS, HANDLE_FIELDS} from './utils'

export function FilterBlock({
  filter,
  onChange,
  onRemove,
  onSubmitEditing,
}: {
  filter: AdvancedFilter
  onChange: (patch: Partial<AdvancedFilter>) => void
  onRemove: () => void
  onSubmitEditing?: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const labels = useFilterFieldLabels()
  const modeLabels = {
    include: l({message: 'Include', comment: 'Advanced search filter'}),
    exclude: l({message: 'Exclude', comment: 'Advanced search filter'}),
  }

  return (
    <View
      style={[
        a.gap_sm,
        a.p_md,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
      ]}>
      <View style={[a.flex_row, a.gap_sm, a.align_center]}>
        <InlineMenu.Root>
          <InlineMenu.Trigger
            label={l`Include or exclude matching posts (currently: ${modeLabels[filter.mode]})`}>
            {({props}) => (
              <Button
                {...props}
                label={props.accessibilityLabel}
                size="small"
                color="secondary">
                <ButtonText>{modeLabels[filter.mode]}</ButtonText>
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
            {(['include', 'exclude'] as const).map(mode => (
              <InlineMenu.Item
                key={mode}
                label={modeLabels[mode]}
                onPress={() => onChange({mode})}>
                <InlineMenu.ItemText>{modeLabels[mode]}</InlineMenu.ItemText>
                <InlineMenu.ItemRadio selected={filter.mode === mode} />
              </InlineMenu.Item>
            ))}
          </InlineMenu.Outer>
        </InlineMenu.Root>

        <InlineMenu.Root>
          <InlineMenu.Trigger
            label={l`Select filter type (currently: ${labels[filter.field].title})`}>
            {({props}) => (
              <Button
                {...props}
                label={props.accessibilityLabel}
                size="small"
                color="secondary">
                <ButtonText>{labels[filter.field].title}</ButtonText>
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
            {FILTER_FIELDS.map(field => (
              <InlineMenu.Item
                key={field}
                label={labels[field].title}
                /*
                 * Switching the field type clears any text entered for the
                 * previous type, since values rarely carry over meaningfully
                 * (e.g. a handle is not a domain). Changing include/exclude
                 * mode leaves the text intact - it's the same field.
                 */
                onPress={() => onChange({field, value: ''})}>
                <InlineMenu.ItemText>{labels[field].title}</InlineMenu.ItemText>
                <InlineMenu.ItemRadio selected={filter.field === field} />
              </InlineMenu.Item>
            ))}
          </InlineMenu.Outer>
        </InlineMenu.Root>

        <View style={[a.flex_1]} />

        <Button
          label={l({
            message: 'Remove filter',
            comment: 'Advanced search filter',
          })}
          size="small"
          color="secondary"
          shape="round"
          onPress={onRemove}>
          <ButtonIcon icon={XIcon} />
        </Button>
      </View>

      {HANDLE_FIELDS.has(filter.field) ? (
        <AutocompleteInput
          label={labels[filter.field].label}
          value={filter.value}
          onChangeText={text => onChange({value: text})}
          onSubmitEditing={onSubmitEditing}
        />
      ) : (
        <ClearableInput
          label={labels[filter.field].label}
          value={filter.value}
          onChangeText={text => onChange({value: text})}
          onSubmitEditing={onSubmitEditing}
        />
      )}
    </View>
  )
}
