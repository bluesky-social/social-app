# metro-runtime@0.88.2.patch

Required by [Worklets Bundle Mode](https://docs.swmansion.com/react-native-worklets/docs/bundleMode/).

Without this patch, Fast Refresh updates only reach the RN Runtime, so Worklet
Runtimes don't know about new or changed worklets. The patch makes
`HMRClient` forward each module update to Worklet Runtimes via
`__workletsModuleProxy.propagateModuleUpdate` before evaluating it.

## 0.88.2 port

metro-runtime 0.88.2 ships `HMRClient.addModuleUpdateListener`
([react/metro#2312](https://github.com/react/metro/pull/2312)), and `inject`
now destructures its argument and calls the registered listeners. The call is
re-added at the top of the new `inject`, before the listeners and the eval.

Worklets only switched to that listener in
[software-mansion/react-native-reanimated#11823](https://github.com/software-mansion/react-native-reanimated/pull/11823)
(0.15 nightlies). 0.14.x, which we use, still relies on this patch.

**TODO: Remove when upgrading to react-native-worklets 0.15+, which registers
itself through `addModuleUpdateListener`. Keeping both would send every update
to the Worklet Runtimes twice.**

See [Enable fast refresh on Worklet Runtimes](https://docs.swmansion.com/react-native-worklets/docs/bundleMode/setup/#enable-fast-refresh-on-worklet-runtimes)
and the [upstream patches](https://github.com/software-mansion/react-native-reanimated/tree/main/packages/react-native-worklets/bundleMode/patches).
