import {StyleSheet, View} from 'react-native'
import {useLingui} from '@lingui/react/macro'

import {atoms as a, utils} from '#/alf'
import {type LatestDocument} from '#/components/atmosphere/StandardSite/latestDocuments'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as OutboundIcon} from '#/components/icons/SquareArrowTopRight'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'

/**
 * The publication's newest articles, one line each with its date, split by
 * hairlines in the card's text color. Each leads with an outbound-link icon
 * and opens the article on the publication's site when the record says where
 * it lives.
 */
export function LatestArticles({
  documents,
  color,
  subtleColor,
}: {
  documents: LatestDocument[]
  color: string
  subtleColor: string
}) {
  const {i18n} = useLingui()
  const thisYear = new Date().getFullYear()
  return (
    <View testID="publicationCoverLatest" style={a.w_full}>
      {documents.map((doc, index) => {
        const date = new Date(doc.publishedAt)
        const row = (
          <View
            style={[
              a.w_full,
              a.flex_row,
              a.align_center,
              a.gap_sm,
              {paddingVertical: 5},
              index > 0 && {
                borderTopWidth: StyleSheet.hairlineWidth,
                borderColor: utils.alpha(color, 0.2),
              },
            ]}>
            {/* Only on rows that open the article. */}
            {doc.url ? <OutboundIcon size="sm" fill={subtleColor} /> : null}
            <Text
              emoji
              numberOfLines={1}
              style={[
                a.flex_1,
                a.text_sm,
                a.font_semi_bold,
                a.leading_snug,
                {color},
              ]}>
              {doc.title}
            </Text>
            <Text style={[a.text_xs, {color: subtleColor}]}>
              {i18n.date(date, {
                month: 'short',
                day: 'numeric',
                year: date.getFullYear() === thisYear ? undefined : 'numeric',
              })}
            </Text>
          </View>
        )
        return doc.url ? (
          <Link
            key={doc.uri}
            to={doc.url}
            shouldProxy
            label={doc.title}
            accessibilityHint=""
            style={a.w_full}>
            {row}
          </Link>
        ) : (
          <View key={doc.uri} style={a.w_full}>
            {row}
          </View>
        )
      })}
    </View>
  )
}
