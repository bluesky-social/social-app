import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {type CommonNavigatorParams} from '#/lib/routes/types'
import {logger} from '#/logger'
import {AppIconImage} from '#/screens/Settings/AppIconSettings/AppIconImage'
import {
  type AppIconId,
  type AppIconSet,
} from '#/screens/Settings/AppIconSettings/types'
import {useAppIconSets} from '#/screens/Settings/AppIconSettings/useAppIconSets'
import {
  useCurrentAppIconQuery,
  useSetAppIconMutation,
} from '#/screens/Settings/AppIconSettings/useCurrentAppIcon'
import {atoms as a, useTheme} from '#/alf'
import * as Toggle from '#/components/forms/Toggle'
import * as Layout from '#/components/Layout'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_INTERNAL} from '#/env'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'AppIconSettings'>
export function AppIconSettingsScreen({}: Props) {
  const t = useTheme()
  const {t: l} = useLingui()
  const sets = useAppIconSets()
  const {data: currentAppIcon = 'default_light'} = useCurrentAppIconQuery()
  const {mutate: setAppIcon} = useSetAppIconMutation()

  const onSetAppIcon = (icon: AppIconId) => {
    setAppIcon(icon, {
      onError: error => {
        logger.error('Failed to set app icon', {safeMessage: error})
        Toast.show(l`Couldn’t change the app icon`, {type: 'error'})
      },
    })
  }

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            <Trans>App Icon</Trans>
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>

      <Layout.Content contentContainerStyle={[a.p_lg]}>
        <Group
          label={l`Default icons`}
          value={currentAppIcon}
          onChange={onSetAppIcon}>
          {sets.defaults.map((icon, i) => (
            <Row
              key={icon.id}
              icon={icon}
              isEnd={i === sets.defaults.length - 1}>
              <AppIconImage icon={icon} size={40} />
              <RowText>{icon.name}</RowText>
            </Row>
          ))}
        </Group>

        {IS_INTERNAL && (
          <>
            <Text
              style={[
                a.text_md,
                a.mt_xl,
                a.mb_sm,
                a.font_semi_bold,
                t.atoms.text_contrast_medium,
              ]}>
              <Trans>Bluesky+</Trans>
            </Text>
            <Group
              label={l`Bluesky+ icons`}
              value={currentAppIcon}
              onChange={onSetAppIcon}>
              {sets.core.map((icon, i) => (
                <Row
                  key={icon.id}
                  icon={icon}
                  isEnd={i === sets.core.length - 1}>
                  <AppIconImage icon={icon} size={40} />
                  <RowText>{icon.name}</RowText>
                </Row>
              ))}
            </Group>
          </>
        )}
      </Layout.Content>
    </Layout.Screen>
  )
}

function Group({
  children,
  label,
  value,
  onChange,
}: {
  children: React.ReactNode
  label: string
  value: AppIconId
  onChange: (value: AppIconId) => void
}) {
  return (
    <Toggle.Group
      type="radio"
      label={label}
      values={[value]}
      maxSelections={1}
      onChange={vals => {
        if (vals[0]) onChange(vals[0] as AppIconId)
      }}>
      <View style={[a.flex_1, a.rounded_md, a.overflow_hidden]}>
        {children}
      </View>
    </Toggle.Group>
  )
}

function Row({
  icon,
  children,
  isEnd,
}: {
  icon: AppIconSet
  children: React.ReactNode
  isEnd: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  return (
    <Toggle.Item label={l`Set app icon to ${icon.name}`} name={icon.id}>
      {({hovered, pressed}) => (
        <View
          style={[
            a.flex_1,
            a.p_md,
            a.flex_row,
            a.gap_md,
            a.align_center,
            t.atoms.bg_contrast_25,
            (hovered || pressed) && t.atoms.bg_contrast_50,
            t.atoms.border_contrast_high,
            !isEnd && a.border_b,
          ]}>
          {children}
          <Toggle.Radio />
        </View>
      )}
    </Toggle.Item>
  )
}

function RowText({children}: {children: React.ReactNode}) {
  const t = useTheme()
  return (
    <Text
      style={[
        a.text_md,
        a.font_semi_bold,
        a.flex_1,
        t.atoms.text_contrast_medium,
      ]}>
      {children}
    </Text>
  )
}
