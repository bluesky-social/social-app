import {View} from 'react-native'
import Svg, {
  Circle,
  Defs,
  LinearGradient,
  Mask,
  Pattern,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Person_Stroke2_Corner0_Rounded as PersonIcon} from '#/components/icons/Person'
import {Sparkle_Stroke2_Corner0_Rounded as SparkleIcon} from '#/components/icons/Sparkle'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'

/*
 * Purple and green aren't in the theme palette. Each tile's background is its
 * icon color at low opacity, so it reads on light and dark backgrounds alike.
 */
const PURPLE = '#7C5CFF'
const GREEN = '#14B88A'

export function AboutAtmosphereDialog({
  control,
}: {
  control: Dialog.DialogControlProps
}) {
  const {t: l} = useLingui()
  const t = useTheme()

  return (
    <Dialog.Outer control={control} testID="aboutAtmosphereDialog">
      <Dialog.Handle />
      <Dialog.ScrollableInner
        label={l`What is the Atmosphere?`}
        style={[a.overflow_hidden, web({maxWidth: 500})]}
        contentContainerStyle={[a.px_0, a.pt_0, a.pb_sm]}>
        <View
          style={[
            a.px_2xl,
            a.pb_2xl,
            a.gap_sm,
            {paddingTop: IS_WEB ? 60 : 40},
          ]}>
          <HeaderBackground />
          <Text
            role="heading"
            style={[a.text_3xl, a.font_bold, a.leading_tight, a.pt_sm]}>
            <Trans>What is the Atmosphere?</Trans>
          </Text>
          <Text style={[a.text_md, a.leading_snug, t.atoms.text_contrast_high]}>
            <Trans>
              An open network of connected apps. Bluesky is one of them, so
              you’re already part of it!
            </Trans>
          </Text>
        </View>
        <View style={[a.px_2xl, a.pb_2xl, a.gap_2xl]}>
          <View style={[a.gap_xl]}>
            <Feature
              icon={PersonIcon}
              color={t.palette.primary_500}
              title={l`One account, many apps`}
              description={l`Use your Bluesky account to try apps for blogging, photos, livestreams and more. No starting over.`}
            />
            <Feature
              icon={ChainLinkIcon}
              color={PURPLE}
              title={l`Your stuff stays yours`}
              description={l`Built on the AT Protocol, so your identity, connections and posts aren’t locked inside one platform.`}
            />
            <Feature
              icon={SparkleIcon}
              color={GREEN}
              title={l`Start exploring here`}
              description={l`Discover apps, see what people are making, and keep up with people you follow.`}
            />
          </View>
          <View style={[a.gap_lg]}>
            <Button
              label={l`Got it`}
              color="primary"
              size="large"
              testID="aboutAtmosphereDialogOkay"
              onPress={() => control.close()}>
              <ButtonText>
                <Trans>Got it</Trans>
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
              <Trans>Welcome to the social internet 😀</Trans>
            </Text>
          </View>
        </View>
        <Dialog.Close />
      </Dialog.ScrollableInner>
    </Dialog.Outer>
  )
}

/**
 * Blue and purple glows from the top corners over a dot grid, all fading into
 * the dialog's background. Drawn rather than an image so it fits any width
 * and theme.
 */
function HeaderBackground() {
  const t = useTheme()
  const isLight = t.name === 'light'
  const blueOpacity = isLight ? 0.3 : 0.5
  const purpleOpacity = isLight ? 0.3 : 0.45
  const dotColor = isLight ? t.palette.contrast_300 : t.palette.contrast_200

  return (
    <View
      style={[a.absolute, a.inset_0, a.pointer_events_none]}
      accessible={false}
      importantForAccessibility="no-hide-descendants">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient
            id="aboutAtmosphereBlue"
            cx="0%"
            cy="0%"
            rx="90%"
            ry="90%">
            <Stop
              offset="0"
              stopColor={t.palette.primary_500}
              stopOpacity={blueOpacity}
            />
            <Stop
              offset="1"
              stopColor={t.palette.primary_500}
              stopOpacity={0}
            />
          </RadialGradient>
          <RadialGradient
            id="aboutAtmospherePurple"
            cx="100%"
            cy="0%"
            rx="70%"
            ry="80%">
            <Stop offset="0" stopColor={PURPLE} stopOpacity={purpleOpacity} />
            <Stop offset="1" stopColor={PURPLE} stopOpacity={0} />
          </RadialGradient>
          <LinearGradient id="aboutAtmosphereFade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#fff" stopOpacity={1} />
            <Stop offset="1" stopColor="#fff" stopOpacity={0} />
          </LinearGradient>
          <Mask id="aboutAtmosphereMask">
            <Rect width="100%" height="100%" fill="url(#aboutAtmosphereFade)" />
          </Mask>
          <Pattern
            id="aboutAtmosphereDots"
            patternUnits="userSpaceOnUse"
            width={16}
            height={16}>
            <Circle cx={8} cy={8} r={1} fill={dotColor} />
          </Pattern>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#aboutAtmosphereBlue)" />
        <Rect width="100%" height="100%" fill="url(#aboutAtmospherePurple)" />
        <Rect
          width="100%"
          height="100%"
          fill="url(#aboutAtmosphereDots)"
          mask="url(#aboutAtmosphereMask)"
        />
      </Svg>
    </View>
  )
}

function Feature({
  icon: Icon,
  color,
  title,
  description,
}: {
  icon: React.ComponentType<SVGIconProps>
  color: string
  title: string
  description: string
}) {
  const t = useTheme()

  return (
    <View style={[a.flex_row, a.align_start, a.gap_md]}>
      <View
        style={[
          a.align_center,
          a.justify_center,
          a.rounded_md,
          {width: 40, height: 40},
        ]}>
        <View
          style={[
            a.absolute,
            a.inset_0,
            a.rounded_md,
            {backgroundColor: color, opacity: t.name === 'light' ? 0.12 : 0.22},
          ]}
        />
        <Icon size="md" fill={color} />
      </View>
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text style={[a.text_md, a.font_semi_bold, a.leading_snug]}>
          {title}
        </Text>
        <Text style={[a.text_sm, a.leading_snug, t.atoms.text_contrast_medium]}>
          {description}
        </Text>
      </View>
    </View>
  )
}
