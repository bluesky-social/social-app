/* eslint-disable import/no-nodejs-modules -- Config plugin tests run in Node. */
const fs = require('fs')
const os = require('os')
const path = require('path')

const withAndroidComposeVersion = require('./withAndroidComposeVersion')

const BASE_GRADLE = `buildscript {
  repositories {
    google()
    mavenCentral()
  }
}

apply plugin: "expo-root-project"
apply plugin: "com.facebook.react.rootproject"
`

/**
 * @param {string} projectRoot
 * @param {string} gradleContents
 */
function writeExpoUiGradle(projectRoot, gradleContents) {
  const gradlePath = path.join(
    projectRoot,
    'node_modules/@expo/ui/android/build.gradle',
  )
  fs.mkdirSync(path.dirname(gradlePath), {recursive: true})
  fs.writeFileSync(gradlePath, gradleContents, 'utf8')
}

/**
 * @param {string} projectRoot
 * @param {string} contents
 */
async function runPlugin(projectRoot, contents) {
  /** @type {import('expo/config-plugins').ExportedConfig} */
  const config = withAndroidComposeVersion({
    name: 'Bluesky',
    slug: 'bluesky',
  })
  const mod = config.mods?.android?.projectBuildGradle
  if (!mod) {
    throw new Error('Expected a projectBuildGradle mod')
  }
  const result = await mod({
    ...config,
    modRawConfig: {name: 'Bluesky', slug: 'bluesky'},
    modResults: {
      path: path.join(projectRoot, 'android/build.gradle'),
      contents,
      language: 'groovy',
    },
    modRequest: {
      projectRoot,
      platformProjectRoot: path.join(projectRoot, 'android'),
      platform: 'android',
      modName: 'projectBuildGradle',
      introspect: false,
    },
  })
  return result.modResults.contents
}

describe('withAndroidComposeVersion', () => {
  /** @type {string} */
  let projectRoot

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(
      path.join(os.tmpdir(), 'with-android-compose-version-'),
    )
  })

  afterEach(() => {
    fs.rmSync(projectRoot, {recursive: true, force: true})
  })

  it('pins ext.composeVersion on a clean build.gradle', async () => {
    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.8.0'\n}\n`,
    )

    const result = await runPlugin(projectRoot, BASE_GRADLE)

    expect(result).toContain('ext.composeVersion = "1.8.0"')
    expect(result.match(/ext\.composeVersion\s*=/g)).toHaveLength(1)
  })

  it('replaces the previous Compose version on a repeated non-clean prebuild', async () => {
    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.8.0'\n}\n`,
    )
    const firstPass = await runPlugin(projectRoot, BASE_GRADLE)

    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.9.0'\n}\n`,
    )
    const secondPass = await runPlugin(projectRoot, firstPass)

    expect(secondPass.match(/ext\.composeVersion\s*=\s*"[^"]+"/g)).toEqual([
      'ext.composeVersion = "1.9.0"',
    ])
    expect(
      secondPass.match(
        /\/\/ Keep react-native-pager-view on the Compose version @expo\/ui resolves\./g,
      ),
    ).toHaveLength(1)
  })

  it('is idempotent when re-run with the same Compose version', async () => {
    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.8.0'\n}\n`,
    )

    const firstPass = await runPlugin(projectRoot, BASE_GRADLE)
    const secondPass = await runPlugin(projectRoot, firstPass)

    expect(secondPass).toBe(firstPass)
  })

  it('deduplicates already-duplicated composeVersion blocks from prior prebuilds', async () => {
    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.10.0'\n}\n`,
    )
    const duplicatedGradle = `apply plugin: "expo-root-project"

// Keep react-native-pager-view on the Compose version @expo/ui resolves.
ext.composeVersion = "1.9.0"

// Keep react-native-pager-view on the Compose version @expo/ui resolves.
ext.composeVersion = "1.8.0"
apply plugin: "com.facebook.react.rootproject"
`

    const result = await runPlugin(projectRoot, duplicatedGradle)

    expect(result.match(/ext\.composeVersion\s*=\s*"[^"]+"/g)).toEqual([
      'ext.composeVersion = "1.10.0"',
    ])
    expect(
      result.match(
        /\/\/ Keep react-native-pager-view on the Compose version @expo\/ui resolves\./g,
      ),
    ).toHaveLength(1)
  })

  it('replaces a bare ext.composeVersion assignment without touching comments', async () => {
    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.9.0'\n}\n`,
    )
    const gradleWithBarePin = `apply plugin: "expo-root-project"
// ext.composeVersion = "1.7.0"
ext.composeVersion = '1.8.0'
apply plugin: "com.facebook.react.rootproject"
`

    const result = await runPlugin(projectRoot, gradleWithBarePin)

    expect(result).toContain('// ext.composeVersion = "1.7.0"')
    expect(result.match(/^[ \t]*ext\.composeVersion\s*=.*$/gm)).toEqual([
      'ext.composeVersion = "1.9.0"',
    ])
  })

  it('throws when the expo-root-project plugin marker is missing', async () => {
    writeExpoUiGradle(
      projectRoot,
      `dependencies {\n  implementation 'androidx.compose.foundation:foundation-android:1.8.0'\n}\n`,
    )

    await expect(
      runPlugin(
        projectRoot,
        'apply plugin: "com.facebook.react.rootproject"\n',
      ),
    ).rejects.toThrow(
      'Expected to find the expo-root-project plugin in android/build.gradle.',
    )
  })

  it('throws when @expo/ui does not declare a foundation-android Compose version', async () => {
    writeExpoUiGradle(projectRoot, 'dependencies {}\n')

    await expect(runPlugin(projectRoot, BASE_GRADLE)).rejects.toThrow(
      'Expected to find the androidx.compose.foundation version in @expo/ui.',
    )
  })
})
