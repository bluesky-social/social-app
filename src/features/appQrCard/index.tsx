import {useEffect, useEffectEvent, useState} from 'react'
import {useWindowDimensions, View} from 'react-native'
// @ts-expect-error missing types
import QRCode from 'react-native-qrcode-styled'
import {useAnimatedReaction, useReducedMotion} from 'react-native-reanimated'
import {scheduleOnRN} from 'react-native-worklets'
import {useLingui} from '@lingui/react/macro'

import {useSession} from '#/state/session'
import {useShellLayout} from '#/state/shell/shell-layout'
import {Logo} from '#/view/icons/Logo'
import {atoms as a, useTheme, web} from '#/alf'
import {lightPalette} from '#/alf/themes'
import {Button, ButtonIcon} from '#/components/Button'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/Times'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {device, useStorage} from '#/storage'
import {type AppQrContext, getAppQrContext, getAppQrUrl} from './urls'

/** How long the card stays hidden after being dismissed. */
const DISMISS_DURATION_MS = 30 * 24 * 60 * 60 * 1000

/** Width of the card. */
export const APP_QR_CARD_WIDTH = 200
/** Padding inside the card, the same on every side (`a.p_lg`). */
const CARD_PADDING = 16
/** Gap between the card and the viewport edges. */
export const APP_QR_CARD_MARGIN = 24
/** Minimum gap between the card and content above it. */
const CONTENT_GAP = 8

/** Pause before the card animates in. */
const ENTER_DELAY_MS = 250

/** Fills the card's width, less its padding and 1px borders. */
const QR_SIZE = APP_QR_CARD_WIDTH - CARD_PADDING * 2 - 2
/** The logo tile covers well under the ~25% that error level Q recovers. */
const LOGO_TILE_SIZE = 44
const QR_PIECE_SIZE = 4

/**
 * Logged-out desktop card, fixed to the bottom-right of the viewport, with a
 * QR code for the post or profile being viewed so it can be opened on a phone.
 * Renders nothing on other routes, for anyone who has ever signed in on this
 * browser, after a recent dismissal, or when the experiment flag is off.
 */
export function AppQrCard({
  routeName,
  routeParams,
  avoidTop = 0,
  aboveBottomBar = false,
}: {
  routeName: string
  routeParams?: object
  /**
   * Distance from the top of the viewport that's taken by content the card
   * sits over (the sidebar). The card stays hidden unless it fits below it.
   */
  avoidTop?: number
  /** Sit above the logged-out bottom bar. */
  aboveBottomBar?: boolean
}) {
  const ax = useAnalytics()
  const {hasSession, accounts} = useSession()
  const [dismissedAt, setDismissedAt] = useStorage(device, [
    'appQrCardDismissedAt',
  ])

  if (hasSession || accounts.length > 0) return null
  if (dismissedAt && Date.now() - dismissedAt < DISMISS_DURATION_MS) {
    return null
  }

  const context = getAppQrContext(routeName, routeParams)
  if (!context) return null

  if (!ax.features.enabled(ax.features.WebAppQrCardEnable)) return null

  return (
    <Card
      context={context}
      avoidTop={avoidTop}
      aboveBottomBar={aboveBottomBar}
      onDismiss={() => {
        ax.metric('appQrCard:dismiss', {context: context.type})
        setDismissedAt(Date.now())
      }}
    />
  )
}

function Card({
  context,
  avoidTop,
  aboveBottomBar,
  onDismiss,
}: {
  context: AppQrContext
  avoidTop: number
  aboveBottomBar: boolean
  onDismiss: () => void
}) {
  const t = useTheme()
  const ax = useAnalytics()
  const {t: l} = useLingui()
  const url = getAppQrUrl(context)
  const {height: windowHeight} = useWindowDimensions()
  const {footerHeight} = useShellLayout()
  const [bottomBarHeight, setBottomBarHeight] = useState(0)
  const [cardHeight, setCardHeight] = useState(0)
  const reducedMotion = useReducedMotion()
  /*
   * react-native-qrcode-styled draws at a fixed size per module, and longer
   * links have more modules. A viewBox of the drawn size scales any code to
   * fill QR_SIZE.
   */
  const [qrModules, setQrModules] = useState(0)
  const qrDrawnSize = qrModules * QR_PIECE_SIZE
  /*
   * Snap the logo tile to a whole, odd number of modules. Centered, its edges
   * then fall between dots instead of cutting through them.
   */
  const modulePx = qrModules ? QR_SIZE / qrModules : 0
  const logoTileSize = modulePx
    ? (2 * Math.round((LOGO_TILE_SIZE / modulePx - 1) / 2) + 1) * modulePx
    : LOGO_TILE_SIZE

  useAnimatedReaction(
    () => (aboveBottomBar ? footerHeight.get() : 0),
    height => scheduleOnRN(setBottomBarHeight, height),
  )

  const cardTop =
    windowHeight - APP_QR_CARD_MARGIN - bottomBarHeight - cardHeight
  // Hidden until measured, and whenever it would overlap the content above
  const fits = cardHeight > 0 && cardTop >= avoidTop + CONTENT_GAP

  const onSeen = useEffectEvent(() => {
    ax.metric('appQrCard:seen', {context: context.type})
  })

  // One impression per distinct page, and only while it's actually shown
  useEffect(() => {
    if (fits) onSeen()
  }, [url, fits])

  /*
   * The code is drawn straight onto the card, so its colors follow the theme:
   * dark blues on a light card, near-white blues on a dark one. Fixed light
   * palette values, since they need strong contrast for cameras.
   */
  const qrColors =
    t.scheme === 'dark'
      ? {
          pieces: ['#ffffff', lightPalette.primary_200],
          outerEyes: lightPalette.primary_400,
          innerEyes: '#ffffff',
        }
      : {
          pieces: [lightPalette.primary_950, lightPalette.primary_700],
          outerEyes: lightPalette.primary_500,
          innerEyes: lightPalette.primary_900,
        }

  return (
    <View
      onLayout={e => setCardHeight(e.nativeEvent.layout.height)}
      style={[
        web({
          position: 'fixed',
          right: APP_QR_CARD_MARGIN,
          bottom: APP_QR_CARD_MARGIN + bottomBarHeight,
          // Grow out of the viewport corner
          transformOrigin: 'bottom right',
        }),
        a.align_center,
        a.gap_md,
        a.p_lg,
        a.rounded_md,
        a.border,
        a.shadow_md,
        t.atoms.bg_contrast_25,
        t.atoms.border_contrast_low,
        {width: APP_QR_CARD_WIDTH},
        /*
         * The entrance animation is only added once the card is shown. A CSS
         * animation overrides inline opacity, so adding it earlier would
         * flash the card while it's still being measured.
         */
        fits
          ? [
              reducedMotion ? a.fade_in : a.zoom_fade_in,
              // Let the page settle first. `backwards` keeps it hidden meanwhile
              web({
                animationDelay: `${ENTER_DELAY_MS}ms`,
                animationFillMode: 'backwards',
              }),
            ]
          : {opacity: 0, pointerEvents: 'none'},
      ]}>
      <Text style={[a.px_md, a.text_sm, a.font_semi_bold, a.text_center]}>
        {l`Get the Bluesky app`}
      </Text>

      <View
        accessible
        accessibilityRole="image"
        accessibilityLabel={l`QR code linking to this page in the Bluesky app`}
        accessibilityHint={l`Scan with your phone camera to open this page on your phone`}
        style={{width: QR_SIZE, height: QR_SIZE}}>
        <QRCode
          data={url}
          style={{width: QR_SIZE, height: QR_SIZE}}
          onChangeSize={setQrModules}
          viewBox={`0 0 ${qrDrawnSize} ${qrDrawnSize}`}
          pieceSize={QR_PIECE_SIZE}
          pieceBorderRadius={2}
          errorCorrectionLevel="Q"
          gradient={{
            type: 'linear',
            options: {
              colors: qrColors.pieces,
              start: [0, 0],
              end: [1, 1],
            },
          }}
          outerEyesOptions={{
            borderRadius: 6,
            /*
             * Solid, not a gradient: the library's eye gradients reference
             * mismatched SVG ids, which leaves the eyes unfilled and the code
             * unscannable.
             */
            color: qrColors.outerEyes,
          }}
          innerEyesOptions={{
            borderRadius: 2,
            color: qrColors.innerEyes,
          }}
        />
        <View
          style={[
            a.absolute,
            a.align_center,
            a.justify_center,
            {
              top: (QR_SIZE - logoTileSize) / 2,
              left: (QR_SIZE - logoTileSize) / 2,
              width: logoTileSize,
              height: logoTileSize,
            },
            t.atoms.bg_contrast_25,
          ]}>
          <Logo
            allowVariants={false}
            fill={qrColors.outerEyes}
            width={LOGO_TILE_SIZE - 10}
          />
        </View>
      </View>

      {/* Rendered last so it stacks above the title text */}
      <View style={[a.absolute, {top: 6, right: 6}]}>
        <Button
          label={l`Dismiss`}
          size="tiny"
          shape="round"
          color="secondary"
          variant="ghost"
          // Ghost buttons are filled with the page background, not the card's
          style={{backgroundColor: 'transparent'}}
          onPress={onDismiss}>
          <ButtonIcon icon={CloseIcon} />
        </Button>
      </View>
    </View>
  )
}
