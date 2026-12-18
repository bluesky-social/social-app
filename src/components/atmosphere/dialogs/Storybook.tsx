import {View} from 'react-native'
import {type AtUriString} from '@atproto/syntax'

import {atoms as a} from '#/alf'
import {AboutAtmosphereDialog} from '#/components/atmosphere/dialogs/AboutAtmosphereDialog'
import {type AtmosphereFirstActionSubject} from '#/components/atmosphere/dialogs/AtmosphereFirstActionWelcomeDialog'
import {base as gallery} from '#/components/atmosphere/fixtures'
import {
  document,
  publication,
} from '#/components/atmosphere/standardSite/Storybook'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {useGlobalDialogsControlContext} from '#/components/dialogs/Context'
import {H2, Text} from '#/components/Typography'

const likeUri = 'at://did:plc:storybook/storybook/storybook' as AtUriString

const recommend = (providerId?: string) =>
  ({
    kind: 'recommend',
    view: {
      ...document,
      likeCount: 1,
      viewer: {like: likeUri},
      image: undefined,
      providerId,
    },
  }) satisfies AtmosphereFirstActionSubject

const subscribe = (providerId?: string) =>
  ({
    kind: 'subscribe',
    view: {
      ...publication,
      subscriptionCount: 32,
      viewer: {subscription: likeUri},
      providerId,
    },
  }) satisfies AtmosphereFirstActionSubject

/*
 * Each view as the viewer sees it right after acting on it. A known app gets
 * credited by name; anything else by its website.
 */
const subjects: [string, AtmosphereFirstActionSubject][] = [
  ['Article, known app', recommend('leaflet.pub')],
  ['Article, own website', recommend()],
  [
    'Gallery',
    {
      kind: 'favorite',
      view: {...gallery, likeCount: 8, viewer: {like: likeUri}},
    },
  ],
  ['Publication, known app', subscribe('leaflet.pub')],
  ['Publication, own website', subscribe()],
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
  const {atmosphereFirstActionWelcomeDialogControl: control} =
    useGlobalDialogsControlContext()
  return (
    <Button
      label={title}
      color="secondary"
      size="small"
      onPress={() => control.open(subject)}>
      <ButtonText>{title}</ButtonText>
    </Button>
  )
}
