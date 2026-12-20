import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {InviteFriendsDialog} from '#/features/inviteFriends'

export default function InviteFriendsStory() {
  const control = Dialog.useDialogControl()

  return (
    <>
      <Button
        color="primary"
        size="large"
        onPress={() => control.open()}
        label="Open invite friends sheet (APP-2142)">
        <ButtonText>Open invite friends sheet (APP-2142)</ButtonText>
      </Button>
      <InviteFriendsDialog control={control} />
    </>
  )
}
