import {View} from 'react-native'
import {Image} from 'expo-image'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, web} from '#/alf'
import {themes} from '#/alf/themes'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {useNuxDialogContext} from '#/components/dialogs/nuxs'
import {Text} from '#/components/Typography'
import {IS_E2E} from '#/env'
import {getAccountEditEligibility} from '#/features/editPost/util'
import {createIsEnabledCheck} from './utils'

/*
 * Accounts too new to edit would only hit the "account too new" notice, so
 * skip them. The NUX has its own gate so it can roll out after editing itself;
 * check the editing gate first so the NUX gate only tracks exposure for users
 * who can actually edit.
 */
export const enabled = createIsEnabledCheck(props => {
  return (
    !IS_E2E &&
    getAccountEditEligibility(props.currentProfile.createdAt).eligible &&
    props.features.enabled(props.features.PostEditingEnable) &&
    props.features.enabled(props.features.PostEditingNuxEnable)
  )
})

export function EditPostsAnnouncement() {
  const {t: l} = useLingui()
  const nuxDialogs = useNuxDialogContext()
  const control = Dialog.useDialogControl()

  Dialog.useAutoOpen(control)

  return (
    <Dialog.Outer
      control={control}
      onClose={() => nuxDialogs.dismissActiveNux()}
      nativeOptions={{preventExpansion: true}}>
      {/* The illustration has a light background in every theme */}
      <Dialog.Handle fill={themes.lightPalette.contrast_200} />
      <Dialog.ScrollableInner
        label={l`Introducing post editing`}
        style={[web({maxWidth: 440})]}
        contentContainerStyle={[a.pt_0, a.px_0]}>
        <View
          style={[
            a.overflow_hidden,
            web({
              borderTopLeftRadius: a.rounded_md.borderRadius,
              borderTopRightRadius: a.rounded_md.borderRadius,
            }),
          ]}>
          <Image
            accessibilityIgnoresInvertColors
            source={require('../../../../assets/images/edit_posts_announcement_nux.webp')}
            style={[a.w_full, {aspectRatio: 1508 / 880}]}
            alt={l`Two hands holding a printed post. One hand crosses out a line of the post with a red pencil and writes a new line below it.`}
            useAppleWebpCodec
          />
        </View>
        <View style={[a.px_2xl, a.pt_2xl, a.gap_4xl]}>
          <View style={[a.gap_sm]}>
            <Text
              style={[a.text_4xl, a.leading_tight, a.font_bold, a.text_center]}>
              <Trans>Edit Posts</Trans>
            </Text>
            <Text style={[a.text_md, a.leading_snug, a.text_center]}>
              <Trans>
                Typo? Second thoughts? Fix it without deleting and starting
                over.
              </Trans>
            </Text>
          </View>
          <Button
            label={l`Close`}
            size="large"
            color="primary"
            onPress={() => control.close()}>
            <ButtonText>
              <Trans context="edit posts announcement">Finally</Trans>
            </ButtonText>
          </Button>
        </View>
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}
