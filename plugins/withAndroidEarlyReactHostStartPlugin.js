const {withMainApplication} = require('expo/config-plugins')

const anchor = 'ApplicationLifecycleDispatcher.onApplicationCreate(this)'

const imports = [
  'import android.app.ActivityManager',
  'import android.util.Log',
  'import com.facebook.soloader.SoLoader',
  'import dalvik.system.BaseDexClassLoader',
]

/*
 * Native libraries that would otherwise be loaded lazily on the JS thread (or
 * the native modules thread) while the bundle evaluates and Home renders, in
 * the order they are first needed. Taken from a Perfetto trace of a cold
 * start: the `SoLoader.loadLibrary[...]` slices on `mqt_v_js`/`mqt_v_native`.
 *
 * Every name must be in the APK. A name that isn't makes SoLoader run its
 * recovery steps under a lock that blocks every other load, so names that the
 * class loader can't find are skipped and logged instead.
 */
const preloadedLibraries = [
  'worklets',
  'expo-modules-core',
  'react_codegen_rnscreens',
  'gesturehandler',
  'reanimated',
  'rnscreens',
]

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
 *
 * While the ReactHost initializes, a second thread loads the libraries in
 * `preloadedLibraries`, so the JS thread finds them already loaded. If the JS
 * thread gets to one first, or while it is loading, SoLoader makes it wait for
 * that load rather than load it twice.
 */
const start = `
    if (!BuildConfig.DEBUG) {
      val process = ActivityManager.RunningAppProcessInfo()
      ActivityManager.getMyMemoryState(process)
      if (process.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND) {
        reactHost.start()
        Thread({
          val loader = classLoader as? BaseDexClassLoader
          for (lib in arrayOf(${preloadedLibraries.map(l => `"${l}"`).join(', ')})) {
            if (loader?.findLibrary(lib) == null) {
              Log.w("MainApplication", "Not preloading lib$lib.so, it isn't in the APK")
              continue
            }
            try {
              SoLoader.loadLibrary(lib)
            } catch (e: Throwable) {
              Log.w("MainApplication", "Could not preload lib$lib.so", e)
            }
          }
        }, "SoPreload").start()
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
    if (contents.includes(start)) {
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
