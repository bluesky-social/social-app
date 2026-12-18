import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {atoms as a, useTheme, web} from '#/alf'
import {AtmosphereGlowBackground} from '#/components/atmosphere/AtmosphereBackground'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {Person_Stroke2_Corner0_Rounded as PersonIcon} from '#/components/icons/Person'
import {Sparkle_Stroke2_Corner0_Rounded as SparkleIcon} from '#/components/icons/Sparkle'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalLinkIcon} from '#/components/icons/Square'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {IS_WEB} from '#/env'

/*
 * Purple and green aren't in the theme palette. Each tile's background is its
 * icon color at low opacity, so it reads on light and dark backgrounds alike.
 */
const PURPLE = '#7C5CFF'
const GREEN = '#14B88A'

/**
 * The blog post from `atmosphere_screen:blog_post:config`, so the link can
 * change without a release. Anything but an https URL hides it.
 */
function useBlogPostUrl() {
  const ax = useAnalytics()
  const {url} = ax.features.getValue<{url?: unknown}>(
    ax.features.AtmosphereScreenBlogPostConfig,
    {},
  )
  return typeof url === 'string' && /^https:\/\/\S+$/.test(url)
    ? url
    : undefined
}

export function AboutAtmosphereDialog({
  control,
}: {
  control: Dialog.DialogControlProps
}) {
  const {t: l} = useLingui()
  const t = useTheme()
  const blogPostUrl = useBlogPostUrl()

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
          <AtmosphereGlowBackground />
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
            <View style={[a.gap_sm]}>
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
              {blogPostUrl && (
                <Link
                  to={blogPostUrl}
                  label={l`Read the blog post`}
                  color="secondary"
                  size="large"
                  // Links start-align their content; this one is a button.
                  style={[a.justify_center]}
                  testID="aboutAtmosphereDialogBlogPost">
                  <ButtonText>
                    <Trans>Read the blog post</Trans>
                  </ButtonText>
                  <ButtonIcon icon={ExternalLinkIcon} />
                </Link>
              )}
            </View>
            <Text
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
