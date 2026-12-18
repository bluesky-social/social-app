# @react-native/gradle-plugin patch

SoLoader loads React Native's merged native libraries by reading each one's
ELF dependency list in Java and then loading every dependency through its own
lookup (logcat: `Falling back to custom ELF parsing when loading
libreactnative.so, this can be slow`). That's 20-30 ms of `Application.onCreate`
on the main thread on a mid-range phone.

Backport of https://github.com/react/react-native/pull/60066 (open, head
`bba4e1a3c27fa16a2a6d93b1bb1050dceb7c0933`). The generated
`ReactNativeApplicationEntryPoint.loadReactNative()` prepends SoLoader's
`SystemLoadWrapperSoSource` after `SoLoader.init`, so each library loads with
one `System.loadLibrary` call and the dynamic linker resolves its
dependencies. Libraries the class loader can't find fall through to SoLoader's
own sources. 0.88's template wraps `SoLoader.init` in a `try`, so the call goes
inside it.

**TODO: Remove after upgrading to a React Native release containing #60066, or
drop it if the PR is closed.**
