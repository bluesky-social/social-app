import {useEffect, useRef} from 'react'
import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {Nux, useNux, useSaveNux} from '#/state/queries/nuxs'
import {useSession} from '#/state/session'
import {GalleryCard} from '#/screens/Atmosphere/ActivityTab/components/GalleryCard'
import {
  getAssociatedProfile,
  getGalleryImages,
} from '#/screens/Atmosphere/data/exploreData'
import {atoms as a, useTheme, web} from '#/alf'
import {AtmosphereDialogHeaderBackground} from '#/components/atmosphere/AtmosphereDialogHeaderBackground'
import {Document} from '#/components/atmosphere/SiteStandard/Document'
import {PublicationCard} from '#/components/atmosphere/SiteStandard/Publication'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {Text} from '#/components/Typography'
import {IS_DEV, IS_WEB} from '#/env'
import {type app} from '#/lexicons'

/** Lets the pressed button's state change register before the dialog opens. */
const OPEN_DELAY_MS = 500

/**
 * Accounts that have been shown the dialog this session, so it opens once
 * even when several cards create records before the NUX save lands.
 */
const shownTo = new Set<string>()

/**
 * Welcomes the viewer the first time they create a record for Atmosphere
 * content (a recommend, a favorite, etc.). Call `onCreate` when the viewer
 * creates one, and render `AtmosphereFirstActionWelcomeDialog` with `control`.
 *
 * Each caller renders its own dialog, rather than one global dialog, so it
 * can open on top of a dialog the action lives in, like the photo dialog.
 */
export function useAtmosphereFirstActionWelcome() {
  const {currentAccount} = useSession()
  const {nux, status} = useNux(Nux.AtmosphereFirstActionWelcomeDialog)
  const {mutate: saveNux} = useSaveNux()
  const control = Dialog.useDialogControl()
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timeout.current), [])

  const onCreate = () => {
    const did = currentAccount?.did
    if (
      !did ||
      status !== 'ready' ||
      (nux?.completed && !IS_DEV) ||
      shownTo.has(did) ||
      timeout.current
    ) {
      return
    }
    timeout.current = setTimeout(() => {
      timeout.current = undefined
      if (shownTo.has(did)) return
      shownTo.add(did)
      // Seen once shown, so closing the app with it open doesn't repeat it.
      saveNux({
        id: Nux.AtmosphereFirstActionWelcomeDialog,
        completed: true,
        data: undefined,
      })
      control.open()
    }, OPEN_DELAY_MS)
  }

  return {control, onCreate}
}

/**
 * What the viewer just acted on: the action, and the content's view, which the
 * dialog previews.
 */
export type AtmosphereFirstActionSubject =
  | {kind: 'recommend'; view: app.bsky.embed.external.ViewArticle}
  | {kind: 'favorite'; view: app.bsky.embed.external.ViewGallery}
  | {kind: 'subscribe'; view: app.bsky.embed.external.ViewArticlePublication}

export function AtmosphereFirstActionWelcomeDialog({
  control,
  subject,
}: {
  control: Dialog.DialogControlProps
  subject: AtmosphereFirstActionSubject
}) {
  const {t: l} = useLingui()
  const t = useTheme()

  let savedText: string
  switch (subject.kind) {
    case 'recommend':
      savedText = l`Your recommendation is saved to your account, not to Bluesky. Other apps can see it too, and use it to power neat user experiences for everyone.`
      break
    case 'favorite':
      savedText = l`Your favorite is saved to your account, not to Bluesky. Other apps can see it too, and use it to power neat user experiences for everyone.`
      break
    case 'subscribe':
      savedText = l`Your subscription is saved to your account, not to Bluesky. Other apps can see it too, and use it to power neat user experiences for everyone.`
      break
  }

  return (
    <Dialog.Outer control={control} testID="atmosphereFirstActionWelcomeDialog">
      <Dialog.Handle />
      <Dialog.ScrollableInner
        label={l`Welcome to the Atmosphere!`}
        style={[a.overflow_hidden, web({maxWidth: 500})]}
        contentContainerStyle={[a.px_0, a.pt_0, a.pb_sm]}>
        <View
          style={[a.px_2xl, a.pb_xl, a.gap_md, {paddingTop: IS_WEB ? 60 : 40}]}>
          <AtmosphereDialogHeaderBackground />
          <Text
            role="heading"
            style={[a.text_3xl, a.font_bold, a.leading_tight, a.pt_sm]}>
            <Trans>Welcome to the Atmosphere!</Trans>
          </Text>
          <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
            <Trans>
              You just interacted with content made outside the Bluesky app,
              without leaving Bluesky. How neat is that?
            </Trans>
          </Text>
        </View>
        <View style={[a.px_2xl, a.pb_xl, a.gap_md]}>
          <Preview subject={subject} />
          <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
            {savedText}
          </Text>
        </View>
        <View style={[a.px_2xl, a.gap_md, a.pb_xl]}>
          <Button
            label={l`Got it`}
            color="primary"
            size="large"
            testID="atmosphereFirstActionWelcomeDialogOkay"
            onPress={() => control.close()}>
            <ButtonText>
              <Trans>That's pretty neat</Trans>
            </ButtonText>
          </Button>
          <Text
            emoji
            style={[
              a.text_sm,
              a.text_center,
              a.leading_snug,
              t.atoms.text_contrast_medium,
            ]}>
            <Trans>The Atmosphere is just getting started 😀</Trans>
          </Text>
        </View>
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}

/**
 * The content's own card, showing the viewer's new recommendation, favorite
 * or subscription. It's only a picture of the card: nothing in it responds to
 * touch or focus, and screen readers hear a summary instead.
 */
function Preview({subject}: {subject: AtmosphereFirstActionSubject}) {
  const {t: l} = useLingui()

  let card: React.ReactNode
  let label: string
  switch (subject.kind) {
    case 'recommend':
      card = <Document view={subject.view} variant="compact" hideMeta />
      label = l({
        message: `Article: ${subject.view.title}`,
        comment:
          'Accessibility label for a preview of the article the viewer just recommended. {title} is its title, written by its author.',
      })
      break
    case 'favorite': {
      const {view} = subject
      // GalleryCard renders nothing without these.
      if (
        !getGalleryImages(view).length ||
        !getAssociatedProfile(view.associatedProfiles)
      ) {
        return null
      }
      card = <GalleryCard content={{type: 'gallery', view}} variant="compact" />
      label = l({
        message: `Gallery: ${view.title}`,
        comment:
          'Accessibility label for a preview of the photo gallery the viewer just favorited. {title} is its title, written by its author.',
      })
      break
    }
    case 'subscribe':
      card = <PublicationCard view={subject.view} />
      label = l({
        message: `Publication: ${subject.view.title}`,
        comment:
          'Accessibility label for a preview of the publication the viewer just subscribed to. {title} is its name, written by its author.',
      })
      break
  }

  return (
    <View
      accessible
      accessibilityLabel={label}
      accessibilityHint=""
      role="group">
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        ref={node => {
          // Keeps keyboard focus out of the card's links and buttons.
          if (IS_WEB && node) {
            ;(node as unknown as HTMLElement).setAttribute('inert', '')
          }
        }}>
        {card}
      </View>
    </View>
  )
}
