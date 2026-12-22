import {useCallback} from 'react'
import {View} from 'react-native'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'
import {Trans} from '@lingui/react/macro'

import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {useCurrentAccountProfile} from '#/state/queries/useCurrentAccountProfile'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, native, useTheme} from '#/alf'
import {ComposerPromptMediaActions} from '#/components/ComposerPromptMediaActions'
import {ComposerPromptPressable} from '#/components/ComposerPromptPressable'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'

export function ComposerPrompt() {
  const t = useTheme()
  const ax = useAnalytics()
  const {_} = useLingui()
  const {openComposer} = useOpenComposer()
  const profile = useCurrentAccountProfile()

  const onPress = useCallback(() => {
    ax.metric('composerPrompt:press', {})
    openComposer({logContext: 'Fab'})
  }, [ax, openComposer])

  if (!profile) {
    return null
  }

  return (
    <ComposerPromptPressable
      onPress={onPress}
      accessibilityLabel={_(msg`Compose new post`)}
      accessibilityHint={_(msg`Opens the post composer`)}
      style={[
        a.align_start,
        {
          paddingLeft: 18,
          paddingRight: 15,
        },
        a.py_md,
        native({
          paddingTop: 10,
          paddingBottom: 10,
        }),
      ]}>
      <UserAvatar
        avatar={profile.avatar}
        size={42}
        type={profile.associated?.labeler ? 'labeler' : 'user'}
      />
      <View
        style={[
          a.flex_1,
          a.ml_md,
          a.flex_row,
          a.align_center,
          a.justify_between,
          {
            height: 40,
          },
        ]}>
        <Text
          style={[
            t.atoms.text_contrast_medium,
            a.text_md,
            {includeFontPadding: false},
          ]}>
          <Trans>What's up?</Trans>
        </Text>
        <ComposerPromptMediaActions
          onOpenComposer={options =>
            openComposer({...options, logContext: 'Fab'})
          }
          onShortcutPress={shortcut =>
            ax.metric(
              shortcut === 'camera'
                ? 'composerPrompt:camera:press'
                : 'composerPrompt:gallery:press',
              {},
            )
          }
        />
      </View>
    </ComposerPromptPressable>
  )
}
