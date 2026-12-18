const {withMainApplication} = require('expo/config-plugins')

const anchor = 'ApplicationLifecycleDispatcher.onApplicationCreate(this)'

const imports = ['import android.app.ActivityManager']

/*
 * Without this, React Native creates its instance (JS runtime, native
 * modules, bundle evaluation) only once MainActivity asks for its surface.
 * Starting the ReactHost here lets that work run on its own thread while
 * Android creates the activity (react-native#60061).
 *
 * It runs after ApplicationLifecycleDispatcher, because expo-updates picks the
 * bundle to launch in its application lifecycle listener.
 *
 * The process also starts with no UI, for a push message or a widget update.
 * Loading the whole app there would cost battery for nothing, so it only
 * starts when the process starts in the foreground, i.e. for an activity.
 * Debug builds are skipped, because the dev launcher picks the bundle URL
 * after the activity starts.
 */
const start = `
    if (!BuildConfig.DEBUG) {
      val process = ActivityManager.RunningAppProcessInfo()
      ActivityManager.getMyMemoryState(process)
      if (process.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) {
        reactHost.start()
      }
    }`

module.exports = function withAndroidEarlyReactHostStartPlugin(config) {
  return withMainApplication(config, config => {
    let contents = config.modResults.contents
    if (config.modResults.language !== 'kt' || !contents.includes(anchor)) {
      throw Error(
        `Expected to find \`${anchor}\` in MainApplication.kt. ` +
          'You MUST check that Expo lifecycle listeners still run before the ' +
          'ReactHost is started early.',
      )
    }
    if (contents.includes('reactHost.start()')) {
      return config
    }
    const missingImports = imports.filter(i => !contents.includes(i))
    if (missingImports.length) {
      contents = contents.replace(
        /^(package .*)$/m,
        `$1\n\n${missingImports.join('\n')}`,
      )
    }
    contents = contents.replace(anchor, `${anchor}${start}`)
    config.modResults.contents = contents
    return config
  })
}
