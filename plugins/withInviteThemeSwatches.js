/* eslint-disable import/no-nodejs-modules -- Expo config plugins run in Node. */
const fs = require('fs')
const path = require('path')
const {withDangerousMod} = require('expo/config-plugins')

const SWATCH_DIR = 'src/features/inviteFriends/swatches'

/**
 * Adds the invite theme swatches to the iOS app's asset catalog, as
 * `invite-theme-swatch-<theme>` image sets, so native menus can show them.
 * Android loads the same PNGs through the JS bundle.
 */
module.exports = function withInviteThemeSwatches(config) {
  return withDangerousMod(config, [
    'ios',
    cfg => {
      const {projectRoot, platformProjectRoot, projectName} = cfg.modRequest
      const srcDir = path.join(projectRoot, SWATCH_DIR)
      const catalog = path.join(
        platformProjectRoot,
        projectName,
        'Images.xcassets',
      )

      const files = fs.readdirSync(srcDir).flatMap(file => {
        const match = file.match(/^([a-z]+)(?:@(\d)x)?\.png$/)
        return match ? [{file, theme: match[1], scale: match[2] ?? '1'}] : []
      })
      const themes = new Set(files.map(({theme}) => theme))

      for (const theme of themes) {
        const images = files.filter(image => image.theme === theme)
        const dir = path.join(catalog, `invite-theme-swatch-${theme}.imageset`)
        fs.mkdirSync(dir, {recursive: true})
        for (const {file} of images) {
          fs.copyFileSync(path.join(srcDir, file), path.join(dir, file))
        }
        const contents = {
          images: images.map(({file, scale}) => ({
            filename: file,
            idiom: 'universal',
            scale: `${scale}x`,
          })),
          info: {author: 'xcode', version: 1},
          // Never tint the swatch as a one-colour template.
          properties: {'template-rendering-intent': 'original'},
        }
        fs.writeFileSync(
          path.join(dir, 'Contents.json'),
          JSON.stringify(contents, null, 2) + '\n',
        )
      }
      return cfg
    },
  ])
}
