import {View} from 'react-native'
import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {atoms as a, native, useTheme, web} from '#/alf'
import {Pencil_Stroke2_Corner2_Rounded as PencilIcon} from '#/components/icons/Pencil'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {type app} from '#/lexicons'

/**
 * Link to the edit history screen of the post at `postHref`, i.e.
 * `/profile/:name/post/:rkey`.
 */
export function makeEditHistoryLink(postHref: string) {
  return `${postHref}/edit-history`
}

/**
 * Reads `editedAt` off an embedded post view.
 *
 * `app.bsky.embed.record#viewRecord` has `editedAt` upstream, but the
 * published schema we install is missing other fields we rely on, so it isn't
 * in our generated types yet. Read it untyped until it is.
 */
export function getEditedAt(
  view: app.bsky.embed.record.ViewRecord | app.bsky.feed.defs.PostView,
): string | undefined {
  const editedAt = (view as {editedAt?: unknown}).editedAt
  return typeof editedAt === 'string' ? editedAt : undefined
}

/**
 * Small pencil shown after the timestamp of an edited post. Links to the edit
 * history unless `linkDisabled`, e.g. inside a quote card that is itself a
 * link.
 */
export function EditedIcon({
  postHref,
  linkDisabled = false,
}: {
  postHref: string
  linkDisabled?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  if (linkDisabled) {
    return (
      <View
        accessible
        accessibilityLabel={l`Edited`}
        accessibilityHint=""
        style={[a.self_center, a.pl_xs]}>
        <PencilIcon width={14} fill={t.atoms.text_contrast_medium.color} />
      </View>
    )
  }

  return (
    <Link
      to={makeEditHistoryLink(postHref)}
      label={l`Edited, view edit history`}
      hitSlop={HITSLOP_10}
      style={[a.self_center, a.pl_xs]}>
      {({hovered, focused, pressed}) => {
        const active = hovered || focused || pressed
        /*
         * As in WhoCanReply: fades when pressed on native. There's no text to
         * underline on web, so it turns blue like the plain variant there.
         */
        return (
          <View style={[active && native({opacity: 0.5})]}>
            <PencilIcon
              width={14}
              fill={
                IS_WEB && active
                  ? getHoverBlue(t)
                  : t.atoms.text_contrast_medium.color
              }
            />
          </View>
        )
      }}
    </Link>
  )
}

/**
 * "Edited" with a pencil, for the expanded post on the thread screen. Links to
 * the edit history.
 */
export function EditedLabel({postHref}: {postHref: string}) {
  const t = useTheme()
  const {t: l} = useLingui()

  return (
    <Link
      to={makeEditHistoryLink(postHref)}
      label={l`Edited, view edit history`}
      hitSlop={HITSLOP_10}
      style={[a.flex_row, a.align_center, a.gap_2xs]}>
      {({hovered, focused, pressed}) => {
        const active = hovered || focused || pressed
        return (
          <View
            style={[
              a.flex_row,
              a.align_center,
              a.gap_2xs,
              active && native({opacity: 0.5}),
            ]}>
            <PencilIcon
              width={12}
              fill={t.atoms.text_contrast_medium.color}
              aria-hidden
            />
            <Text
              style={[
                a.text_sm,
                t.atoms.text_contrast_medium,
                active && web(a.underline),
              ]}>
              <Trans>Edited</Trans>
            </Text>
          </View>
        )
      }}
    </Link>
  )
}

/**
 * The blue WhoCanReply's plain variant turns on web hover. Dark mode uses the
 * lighter blue 400 swatch, which the inverted dark palette stores as
 * primary_600.
 */
function getHoverBlue(t: ReturnType<typeof useTheme>) {
  return t.scheme === 'dark' ? t.palette.primary_600 : t.palette.primary_500
}
