import {atoms as a, useTheme} from '#/alf'
import {Text} from '#/components/Typography'

/** A titled section of the apps listing. */
export function AppListHeader({title}: {title: string}) {
  const t = useTheme()

  return (
    <Text
      role="heading"
      aria-level={2}
      numberOfLines={1}
      style={[a.px_lg, a.text_xl, a.font_bold, a.leading_snug, t.atoms.text]}>
      {title}
    </Text>
  )
}
