import {View} from 'react-native'
import {AtUri} from '@atproto/syntax'
import {Trans, useLingui} from '@lingui/react/macro'

import {HITSLOP_10} from '#/lib/constants'
import {makeProfileLink} from '#/lib/routes/links'
import {atoms as a, native, useTheme, web} from '#/alf'
import {Pencil_Stroke2_Corner2_Rounded as PencilIcon} from '#/components/icons/Pencil'
import {Link} from '#/components/Link'
import {Text} from '#/components/Typography'
import {IS_WEB} from '#/env'

type EditedPost = {
  author: {did: string; handle: string}
  uri: string
}

function makeEditHistoryLink({author, uri}: EditedPost) {
  return makeProfileLink(author, 'post', new AtUri(uri).rkey, 'edit-history')
}

export function EditedIcon({
  post,
  linkDisabled = false,
}: {
  post: EditedPost
  linkDisabled?: boolean
}) {
  const t = useTheme()
  const {t: l} = useLingui()

  // Too small a target to press on native, where the label in the thread
  // anchor links to the edit history instead
  if (linkDisabled || !IS_WEB) {
    return (
      <View
        accessible
        accessibilityLabel={l`Edited`}
        accessibilityHint=""
        // @ts-expect-error web only
        dataSet={IS_WEB ? {tooltip: l`Edited`} : undefined}
        style={[a.self_center, a.pl_xs]}>
        <PencilIcon width={14} fill={t.atoms.text_contrast_medium.color} />
      </View>
    )
  }

  return (
    <Link
      to={makeEditHistoryLink(post)}
      label={l`Edited, view edit history`}
      hitSlop={HITSLOP_10}
      style={[a.self_center, a.pl_xs]}>
      {({hovered, focused}) => (
        // @ts-expect-error web only
        <View dataSet={{tooltip: l`Edited`}}>
          <PencilIcon
            width={14}
            fill={
              hovered || focused
                ? getHoverBlue(t)
                : t.atoms.text_contrast_medium.color
            }
          />
        </View>
      )}
    </Link>
  )
}

export function EditedLabel({post}: {post: EditedPost}) {
  const t = useTheme()
  const {t: l} = useLingui()

  return (
    <Link
      to={makeEditHistoryLink(post)}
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

// WhoCanReply's hover blue. The dark palette is inverted, so primary_600 is
// the lighter swatch.
function getHoverBlue(t: ReturnType<typeof useTheme>) {
  return t.scheme === 'dark' ? t.palette.primary_600 : t.palette.primary_500
}
