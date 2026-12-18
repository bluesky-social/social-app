import {useEffect, useRef} from 'react'
import {View} from 'react-native'
import {LinearGradient} from 'expo-linear-gradient'
import {Trans, useLingui} from '@lingui/react/macro'

import {Nux, useNux, useSaveNux} from '#/state/queries/nuxs'
import {useSession} from '#/state/session'
import {atoms as a, useTheme, utils, web} from '#/alf'
import {AtmosphereGlowBackground} from '#/components/atmosphere/AtmosphereBackground'
import {
  getAssociatedProfile,
  getGalleryImages,
} from '#/components/atmosphere/content'
import {BlogPostButton} from '#/components/atmosphere/dialogs/BlogPostButton'
import {PhotoCard} from '#/components/atmosphere/PhotoCard'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {Document} from '#/components/atmosphere/standardSite/Document'
import {PublicationCard} from '#/components/atmosphere/standardSite/PublicationCard'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {useGlobalDialogsControlContext} from '#/components/dialogs/Context'
import {Text} from '#/components/Typography'
import {IS_DEV, IS_WEB} from '#/env'
import {type app} from '#/lexicons'

/** Lets the pressed button's state change register before the dialog opens. */
const OPEN_DELAY_MS = 500

/** How much of the bottom of the content's card the preview shows. */
const PREVIEW_HEIGHT = 100
/** The fade over the top of the preview, into the dialog background. */
const PREVIEW_FADE_HEIGHT = 60

/**
 * Accounts that have been shown the dialog this session, so it opens once
 * even when several cards create records before the NUX save lands.
 */
const shownTo = new Set<string>()

/**
 * Welcomes the viewer the first time they create a record for Atmosphere
 * content (a recommend, a favorite, etc.). Call `onCreate` when the viewer
 * creates one.
 *
 * Opens the global dialog, so cards in a feed don't each mount one.
 */
export function useAtmosphereFirstActionWelcome() {
  const {currentAccount} = useSession()
  const {nux, status} = useNux(Nux.AtmosphereFirstActionWelcomeDialog)
  const {mutate: saveNux} = useSaveNux()
  const {atmosphereFirstActionWelcomeDialogControl: welcome} =
    useGlobalDialogsControlContext()
  const timeout = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(timeout.current), [])

  const onCreate = (subject: AtmosphereFirstActionSubject) => {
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
      welcome.open(subject)
    }, OPEN_DELAY_MS)
  }

  return {onCreate}
}

/**
 * What the viewer just acted on: the action, and the content's view, which the
 * dialog previews.
 */
export type AtmosphereFirstActionSubject =
  | {kind: 'recommend'; view: app.bsky.embed.external.ViewArticle}
  | {kind: 'favorite'; view: app.bsky.embed.external.ViewGallery}
  | {kind: 'subscribe'; view: app.bsky.embed.external.ViewArticlePublication}

/** The dialog `useAtmosphereFirstActionWelcome` opens. */
export function GlobalAtmosphereFirstActionWelcomeDialog() {
  const {control, value} =
    useGlobalDialogsControlContext().atmosphereFirstActionWelcomeDialogControl
  return (
    <AtmosphereFirstActionWelcomeDialog control={control} subject={value} />
  )
}

export function AtmosphereFirstActionWelcomeDialog({
  control,
  subject,
}: {
  control: Dialog.DialogControlProps
  /** Only unset before the global dialog first opens. */
  subject: AtmosphereFirstActionSubject | undefined
}) {
  return (
    <Dialog.Outer control={control} testID="atmosphereFirstActionWelcomeDialog">
      <Dialog.Handle />
      {subject && <WelcomeContent control={control} subject={subject} />}
    </Dialog.Outer>
  )
}

function WelcomeContent({
  control,
  subject,
}: {
  control: Dialog.DialogControlProps
  subject: AtmosphereFirstActionSubject
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const {intro, details} = useWelcomeText(subject)

  return (
    <Dialog.ScrollableInner
      label={l`Welcome to the Atmosphere!`}
      style={[a.overflow_hidden, web({maxWidth: 500})]}
      contentContainerStyle={[a.px_0, a.pt_0, a.pb_sm]}>
      <View
        style={[a.px_2xl, a.pb_xs, a.gap_md, {paddingTop: IS_WEB ? 34 : 40}]}>
        <AtmosphereGlowBackground />
        <Text
          role="heading"
          // Keeps long titles and translations clear of the web close button.
          style={[a.text_3xl, a.font_bold, a.leading_tight, web(a.pr_4xl)]}>
          <Trans>Welcome to the Atmosphere!</Trans>
        </Text>
        <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
          {intro}
        </Text>
      </View>
      <View style={[a.px_2xl, a.pb_xl, a.gap_xl]}>
        <Preview subject={subject} />
        <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_high]}>
          {details}
        </Text>
      </View>
      <View style={[a.px_2xl, a.pb_xl, a.gap_sm]}>
        <Button
          label={l`Got it`}
          color="primary"
          size="large"
          testID="atmosphereFirstActionWelcomeDialogOkay"
          onPress={() => control.close()}>
          <ButtonText>
            <Trans>Got it</Trans>
          </ButtonText>
        </Button>
        <BlogPostButton testID="atmosphereFirstActionWelcomeDialogBlogPost" />
      </View>
      <Dialog.Close />
    </Dialog.ScrollableInner>
  )
}

/**
 * The dialog's intro, and the details under the preview. The details credit
 * the app the content was made on when we know it, otherwise the website it
 * lives on, in bold. Each permutation is a whole string so translators see the
 * full sentence.
 */
function useWelcomeText(subject: AtmosphereFirstActionSubject) {
  const {t: l} = useLingui()
  const app = getAtmosphereProvider(subject.view.providerId)?.name
  const domain = getDomain(subject.view.uri)

  switch (subject.kind) {
    case 'recommend':
      return {
        intro: l`You just recommended an article made outside of Bluesky. That’s because Bluesky is just one of hundreds of apps in a network known as the Atmosphere.`,
        details: app ? (
          <Trans comment="{app} is the name of the app the article was made on.">
            This article is from <Text style={a.font_bold}>{app}</Text>. Your
            recommendation is saved to your account, so you can sign in to{' '}
            <Text style={a.font_bold}>{app}</Text> with your Bluesky handle to
            see it, and write your own articles.
          </Trans>
        ) : domain ? (
          <Trans comment="{domain} is the article’s website, e.g. example.com.">
            This article lives on <Text style={a.font_bold}>{domain}</Text>.
            Your recommendation is saved to your account, so other apps can use
            it too.
          </Trans>
        ) : (
          <Trans>
            This article lives on its own website. Your recommendation is saved
            to your account, so other apps can use it too.
          </Trans>
        ),
      }
    case 'favorite':
      return {
        intro: l`You just favorited a gallery made outside of Bluesky. That’s because Bluesky is just one of hundreds of apps in a network known as the Atmosphere.`,
        details: app ? (
          <Trans comment="{app} is the name of the app the gallery was shared on.">
            This gallery is from <Text style={a.font_bold}>{app}</Text>. Your
            favorite is saved to your account, so you can sign in to{' '}
            <Text style={a.font_bold}>{app}</Text> with your Bluesky handle to
            see it, and share your own photos.
          </Trans>
        ) : domain ? (
          <Trans comment="{domain} is the gallery’s website, e.g. example.com.">
            This gallery lives on <Text style={a.font_bold}>{domain}</Text>.
            Your favorite is saved to your account, so other apps can use it
            too.
          </Trans>
        ) : (
          <Trans>
            This gallery lives on its own website. Your favorite is saved to
            your account, so other apps can use it too.
          </Trans>
        ),
      }
    case 'subscribe':
      return {
        intro: l`You just subscribed to a publication made outside of Bluesky. That’s because Bluesky is just one of hundreds of apps in a network known as the Atmosphere.`,
        details: app ? (
          <Trans comment="{app} is the name of the app the publication was created on.">
            This publication is from <Text style={a.font_bold}>{app}</Text>.
            Your subscription is saved to your account, so you can sign in to{' '}
            <Text style={a.font_bold}>{app}</Text> with your Bluesky handle to
            see it, and create your own publication.
          </Trans>
        ) : domain ? (
          <Trans comment="{domain} is the publication’s website, e.g. example.com.">
            This publication lives on <Text style={a.font_bold}>{domain}</Text>.
            Your subscription is saved to your account, so other apps can use it
            too.
          </Trans>
        ) : (
          <Trans>
            This publication lives on its own website. Your subscription is
            saved to your account, so other apps can use it too.
          </Trans>
        ),
      }
  }
}

/** The host of the content's URL, if it has one. */
function getDomain(uri: string) {
  try {
    return new URL(uri).host || undefined
  } catch {
    return undefined
  }
}

/**
 * The bottom of the content's own card, showing the viewer's new
 * recommendation, favorite or subscription, faded out at the top. It's only a
 * picture of the card: nothing in it responds to touch or focus, and screen
 * readers hear a summary instead.
 */
function Preview({subject}: {subject: AtmosphereFirstActionSubject}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const bg = t.atoms.bg.backgroundColor

  let card: React.ReactNode
  let label: string
  switch (subject.kind) {
    case 'recommend':
      card = <Document view={subject.view} variant="compact" />
      label = l({
        message: `Article: ${subject.view.title}`,
        comment:
          'Accessibility label for a preview of the article the viewer just recommended. {title} is its title, written by its author.',
      })
      break
    case 'favorite': {
      const {view} = subject
      // PhotoCard renders nothing without these.
      if (
        !getGalleryImages(view).length ||
        !getAssociatedProfile(view.associatedProfiles)
      ) {
        return null
      }
      card = <PhotoCard view={view} />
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
      role="group"
      // Pins the full-size card to the bottom, clipping its top.
      style={[a.overflow_hidden, a.justify_end, {maxHeight: PREVIEW_HEIGHT}]}>
      <View
        pointerEvents="none"
        style={[a.flex_shrink_0]}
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
      <LinearGradient
        key={t.name} // Android doesn't update when the colors change.
        colors={[bg, bg, utils.alpha(bg, 0.75), utils.alpha(bg, 0)]}
        locations={[0, 0.15, 0.5, 1]}
        style={[
          a.absolute,
          a.top_0,
          a.left_0,
          a.right_0,
          a.pointer_events_none,
          {height: PREVIEW_FADE_HEIGHT},
        ]}
      />
    </View>
  )
}
