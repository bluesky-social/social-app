import {Context, useAlf} from '#/alf'
import {useThemeName} from '#/alf/util/useColorModeTheme'

/**
 * Restores the app's color mode theme for content that leaves a card's forced
 * theme, like menus opened from the PhotoCard's dark overlay.
 *
 * Renders the alf Context directly (rather than nesting a ThemeProvider) so
 * that font-scale and any parent theme overrides stay live in the subtree.
 */
export function AppThemeProvider({children}: {children: React.ReactNode}) {
  const alf = useAlf()
  const themeName = useThemeName()
  if (alf.themeName === themeName) return children

  const value = {...alf, themeName, theme: alf.themes[themeName]}
  return <Context.Provider value={value}>{children}</Context.Provider>
}
