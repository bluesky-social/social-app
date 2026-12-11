import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {atoms as a} from '#/alf'
import {ActionChips} from '#/components/atmosphere/ActionChips'
import {AppName} from '#/components/atmosphere/AppName'
import {AtmosphereCardMenu} from '#/components/atmosphere/AtmosphereCardMenu'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {SubscribeButton} from '#/components/atmosphere/StandardSite/PublicationCard'
import {Newspaper_Stroke2_Corner2_Rounded as PublicationLabelIcon} from '#/components/icons/Newspaper'
import {Text} from '#/components/Typography'
import {type app, site} from '#/lexicons'

/**
 * The card's last row: the app the publication is on, or what it is, then
 * the subscribe button and menu in the card's colors, swapped.
 */
export function Footer({
  view,
  author,
  fill,
  color,
  subtleColor,
}: {
  view: app.bsky.embed.external.ViewArticlePublication
  author?: app.bsky.actor.defs.ProfileViewBasic
  /** The card's color. */
  fill: string
  /** The card's text color. */
  color: string
  subtleColor: string
}) {
  const provider = getAtmosphereProvider(view.providerId)

  return (
    <View style={[a.flex_row, a.align_center, a.gap_sm, a.pt_xs]}>
      {/* The app it's on, or what it is, quieter than the name. */}
      <View style={[a.flex_1, a.flex_row, a.align_center]}>
        {provider ? (
          <View testID="publicationCoverApp">
            <AppName app={provider} color={subtleColor}>
              {provider.name}
            </AppName>
          </View>
        ) : (
          /*
           * Without a known app to name, say what this is, so the card
           * isn't mistaken for an article.
           */
          <View
            testID="publicationCoverLabel"
            style={[a.flex_row, a.align_center, a.gap_xs]}>
            <PublicationLabelIcon size="sm" style={{color: subtleColor}} />
            <Text style={[a.text_sm, a.font_semi_bold, {color: subtleColor}]}>
              <Trans comment="Label in the corner of a publication card when the app it is published on is not known. A publication is a blog or newsletter.">
                Publication
              </Trans>
            </Text>
          </View>
        )}
      </View>
      <SubscribeButton
        view={view}
        inverted
        size="tiny"
        /*
         * The button swaps the card's two colors, so it reads as the
         * publication's own.
         */
        colors={{background: color, foreground: fill}}
      />
      {/* A chip in the same colors as Subscribe, beside it. */}
      <ActionChips color={fill} backgroundColor={color}>
        <AtmosphereCardMenu
          inline
          type="publication"
          item={view}
          reportableTypes={[site.standard.publication.$type]}
          author={author}
        />
      </ActionChips>
    </View>
  )
}
