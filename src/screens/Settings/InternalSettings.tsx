import {View} from 'react-native'
import {type NativeStackScreenProps} from '@react-navigation/native-stack'

import {useCanUseInternalSettings} from '#/lib/hooks/useIsBskyTeam'
import {type CommonNavigatorParams} from '#/lib/routes/types'
import * as SettingsList from '#/screens/Settings/components/SettingsList'
import {atoms as a, useTheme} from '#/alf'
import * as Toggle from '#/components/forms/Toggle'
import * as Layout from '#/components/Layout'
import {Text} from '#/components/Typography'
import {useCompatComposerEnabled} from '#/storage/hooks/compat-composer'

type Props = NativeStackScreenProps<CommonNavigatorParams, 'InternalSettings'>

/**
 * Settings for Bluesky team members only. Copy here is intentionally not
 * translated, since only internal testers see it.
 */
export function InternalSettingsScreen({}: Props) {
  const canUse = useCanUseInternalSettings()

  return (
    <Layout.Screen>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>
            Bluesky internal settings
          </Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot />
      </Layout.Header.Outer>
      <Layout.Content>
        {canUse ? <InternalSettings /> : <NotAvailable />}
      </Layout.Content>
    </Layout.Screen>
  )
}

function InternalSettings() {
  const t = useTheme()
  const [compatComposerEnabled, setCompatComposerEnabled] =
    useCompatComposerEnabled()

  return (
    <SettingsList.Container>
      <Toggle.Item
        name="compat_composer"
        label="Use the new composer engine"
        value={compatComposerEnabled}
        onChange={setCompatComposerEnabled}>
        <SettingsList.Item>
          <View style={[a.flex_1, a.gap_2xs]}>
            <SettingsList.ItemText style={[a.font_semi_bold]}>
              New composer engine
            </SettingsList.ItemText>
            <Text
              style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
              Use the existing composer UI running on the new composer engine.
              Applies to this device only.
            </Text>
          </View>
          <Toggle.Platform />
        </SettingsList.Item>
      </Toggle.Item>
    </SettingsList.Container>
  )
}

function NotAvailable() {
  const t = useTheme()
  return (
    <View style={[a.p_xl]}>
      <Text style={[a.text_md, t.atoms.text_contrast_medium]}>
        These settings aren’t available for this account.
      </Text>
    </View>
  )
}
