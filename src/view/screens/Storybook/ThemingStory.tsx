import {Theming} from '#/view/screens/Storybook/Theming'
import {ThemeProvider} from '#/alf'

export default function ThemingStory() {
  return (
    <>
      <ThemeProvider theme="light">
        <Theming />
      </ThemeProvider>
      <ThemeProvider theme="dim">
        <Theming />
      </ThemeProvider>
      <ThemeProvider theme="dark">
        <Theming />
      </ThemeProvider>
    </>
  )
}
