import {View} from 'react-native'
import {type AtUriString} from '@atproto/syntax'

import {base as gallery} from '#/screens/Atmosphere/ActivityTab/components/GalleryCardStorybook'
import {AboutAtmosphereDialog} from '#/screens/Atmosphere/components/AboutAtmosphereDialog'
import {atoms as a} from '#/alf'
import {
  type AtmosphereFirstActionSubject,
  AtmosphereFirstActionWelcomeDialog,
} from '#/components/atmosphere/AtmosphereFirstActionWelcomeDialog'
import {
  document,
  publication,
} from '#/components/atmosphere/SiteStandard/Storybook'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {H2, Text} from '#/components/Typography'

const likeUri = 'at://did:plc:storybook/storybook/storybook' as AtUriString

/* Each view as the viewer sees it right after acting on it. */
const subjects: [string, AtmosphereFirstActionSubject][] = [
  [
    'Recommend',
    {
      kind: 'recommend',
      view: {
        ...document,
        likeCount: 1,
        viewer: {like: likeUri},
        image: undefined,
      },
    },
  ],
  [
    'Favorite',
    {
      kind: 'favorite',
      view: {...gallery, likeCount: 8, viewer: {like: likeUri}},
    },
  ],
  [
    'Subscribe',
    {
      kind: 'subscribe',
      view: {
        ...publication,
        subscriptionCount: 32,
        viewer: {subscription: likeUri},
      },
    },
  ],
]

/** The Atmosphere dialogs, for manual QA. */
export function AtmosphereDialogsStorybook() {
  const aboutControl = Dialog.useDialogControl()

  return (
    <View style={[a.gap_lg]}>
      <View style={[a.gap_md]}>
        <H2>About the Atmosphere</H2>
        <View style={[a.flex_row]}>
          <Button
            label="Open"
            color="secondary"
            size="small"
            onPress={() => aboutControl.open()}>
            <ButtonText>Open</ButtonText>
          </Button>
        </View>
        <AboutAtmosphereDialog control={aboutControl} />
      </View>
      <View style={[a.gap_md]}>
        <H2>First-action welcome</H2>
        <Text>
          The card previews are inert, so nothing in them can write a record.
        </Text>
        <View style={[a.flex_row, a.flex_wrap, a.gap_sm]}>
          {subjects.map(([title, subject]) => (
            <WelcomeButton key={title} title={title} subject={subject} />
          ))}
        </View>
      </View>
    </View>
  )
}

function WelcomeButton({
  title,
  subject,
}: {
  title: string
  subject: AtmosphereFirstActionSubject
}) {
  const control = Dialog.useDialogControl()
  return (
    <>
      <Button
        label={title}
        color="secondary"
        size="small"
        onPress={() => control.open()}>
        <ButtonText>{title}</ButtonText>
      </Button>
      <AtmosphereFirstActionWelcomeDialog control={control} subject={subject} />
    </>
  )
}
