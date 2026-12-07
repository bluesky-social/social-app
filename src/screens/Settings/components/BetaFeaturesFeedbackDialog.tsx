import {useState} from 'react'
import {useLingui} from '@lingui/react/macro'

import {type DialogControlProps} from '#/components/Dialog'
import {FeedbackDialog} from '#/components/FeedbackDialog'
import * as Select from '#/components/Select'
import {useAnalytics} from '#/analytics'

export function BetaFeaturesFeedbackDialog({
  control,
  betaFeatures,
}: {
  control: DialogControlProps
  /** The current beta features, with the localized names shown in settings. */
  betaFeatures: {key: string; name: string}[]
}) {
  const {t: l} = useLingui()
  const ax = useAnalytics()
  const [selectedKey, setSelectedKey] = useState('')
  const selectedFeatureKey =
    betaFeatures.length === 1
      ? betaFeatures[0].key
      : betaFeatures.find(feature => feature.key === selectedKey)?.key

  return (
    <FeedbackDialog
      control={control}
      source="betaFeatures"
      title={l`Share feedback`}
      description={l`We’d love to hear about your experience testing beta features!`}
      tags={selectedFeatureKey ? {betaFeature: selectedFeatureKey} : undefined}
      contexts={{
        betaFeatures: {keys: betaFeatures.map(feature => feature.key)},
      }}
      canSubmit={!!selectedFeatureKey}
      onSuccess={({feedbackLength}) => {
        if (selectedFeatureKey) {
          ax.metric('betaFeatures:feedback:submit', {
            betaFeatureKeys: [selectedFeatureKey],
            feedbackLength,
          })
        }
      }}
      onClose={() => setSelectedKey('')}>
      {({isPending}) =>
        betaFeatures.length > 1 && (
          <Select.Root
            value={selectedFeatureKey ?? ''}
            onValueChange={setSelectedKey}
            disabled={isPending}>
            <Select.Trigger label={l`Select a beta feature`}>
              <Select.ValueText placeholder={l`Select a beta feature`} />
              <Select.Icon />
            </Select.Trigger>
            <Select.Content
              label={l`Select a beta feature`}
              items={betaFeatures.map(feature => ({
                value: feature.key,
                label: feature.name,
              }))}
              renderItem={({label, value}) => (
                <Select.Item value={value} label={label}>
                  <Select.ItemIndicator />
                  <Select.ItemText>{label}</Select.ItemText>
                </Select.Item>
              )}
            />
          </Select.Root>
        )
      }
    </FeedbackDialog>
  )
}
