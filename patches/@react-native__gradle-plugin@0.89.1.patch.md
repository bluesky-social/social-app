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
dependencies. 0.89's template wraps `SoLoader.init` in a `try`, so the call goes
inside it.

One change from the PR, which targets SoLoader 0.13.0: 0.89 ships 0.12.1, where
`SystemLoadWrapperSoSource` only catches `Exception`. `System.loadLibrary` throws
`UnsatisfiedLinkError`, an `Error`, for a library it can't find, and as this is
the first source, that would keep SoLoader from ever trying its own. Its recovery
for broken installs couldn't work either. We catch the error and return
`LOAD_RESULT_NOT_FOUND`, as 0.13.0 does.

**TODO: Remove after upgrading to a React Native release containing #60066, or
drop it if the PR is closed.**
