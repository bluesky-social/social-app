import {Activity, useCallback, useEffect, useState} from 'react'
import {BackHandler, useWindowDimensions, View} from 'react-native'
import {Drawer, useDrawerProgress} from 'react-native-drawer-layout'
import {useAnimatedReaction} from 'react-native-reanimated'
import {useSafeAreaInsets} from 'react-native-safe-area-context'
import {scheduleOnRN} from 'react-native-worklets'
import {NavigationBar} from 'expo-navigation-bar'
import {StatusBar} from 'expo-status-bar'
import {BottomSheetOutlet} from '@bsky.app/bottom-sheet'
import {updateActiveViewAsync} from '@bsky.app/expo-bluesky-swiss-army/src/VisibilityView'
import {useNavigation, useNavigationState} from '@react-navigation/native'

import {useDedupe} from '#/lib/hooks/useDedupe'
import {useIntentHandler} from '#/lib/hooks/useIntentHandler'
import {useNotificationsHandler} from '#/lib/hooks/useNotificationHandler'
import {useOTAUpdateRecovery} from '#/lib/hooks/useOTAUpdates'
import {useNotificationChannels} from '#/lib/notifications/channels'
import {useNotificationsRegistration} from '#/lib/notifications/notifications'
import {isStateAtTabRoot} from '#/lib/routes/helpers'
import {useDialogFullyExpandedCountContext} from '#/state/dialogs'
import {useSession} from '#/state/session'
import {
  useIsDrawerOpen,
  useIsDrawerSwipeDisabled,
  useSetDrawerOpen,
} from '#/state/shell'
import {useCloseAnyActiveElement} from '#/state/util'
import {ErrorBoundary} from '#/view/com/util/ErrorBoundary'
import {Deactivated} from '#/screens/Deactivated'
import {TakendownNavigator} from '#/screens/TakendownNavigator'
import {atoms as a, select, useBreakpoints, useTheme} from '#/alf'
import {setSystemUITheme} from '#/alf/util/systemUI'
import {AgeAssuranceRedirectDialog} from '#/components/ageAssurance/AgeAssuranceRedirectDialog'
import {GlobalAtmosphereFirstActionWelcomeDialog} from '#/components/atmosphere/dialogs/AtmosphereFirstActionWelcomeDialog'
import {useDialogControl} from '#/components/Dialog'
import {EmailDialog} from '#/components/dialogs/EmailDialog'
import {InAppBrowserConsentDialog} from '#/components/dialogs/InAppBrowserConsent'
import {LinkWarningDialog} from '#/components/dialogs/LinkWarning'
import {MutedWordsDialog} from '#/components/dialogs/MutedWords'
import {NuxDialogs} from '#/components/dialogs/nuxs'
import {SigninDialog} from '#/components/dialogs/Signin'
import {Lightbox} from '#/components/Lightbox'
import {GlobalReportDialog} from '#/components/moderation/ReportDialog'
import {
  Outlet as PolicyUpdateOverlayPortalOutlet,
  usePolicyUpdateContext,
} from '#/components/PolicyUpdateOverlay'
import {Outlet as PortalOutlet} from '#/components/Portal'
import {useAgeAssurance} from '#/ageAssurance'
import {DataUnavailableScreen} from '#/ageAssurance/components/DataUnavailableScreen'
import {NoAccessScreen} from '#/ageAssurance/components/NoAccessScreen'
import {RedirectOverlay} from '#/ageAssurance/components/RedirectOverlay'
import {PassiveAnalytics} from '#/analytics/PassiveAnalytics'
import {IS_ANDROID, IS_IOS, IS_LIQUID_GLASS} from '#/env'
import {InviteFriendsDialog} from '#/features/inviteFriends'
import {RoutesContainer, TabsNavigator} from '#/Navigation'
import {Composer} from './Composer'
import {DrawerContent} from './Drawer'

function ShellInner() {
  const insets = useSafeAreaInsets()
  const {state: policyUpdateState} = usePolicyUpdateContext()

  const closeAnyActiveElement = useCloseAnyActiveElement()

  useNotificationsRegistration()
  useNotificationsHandler()
  useNotificationChannels()

  useEffect(() => {
    if (IS_ANDROID) {
      const listener = BackHandler.addEventListener('hardwareBackPress', () => {
        return closeAnyActiveElement()
      })

      return () => {
        listener.remove()
      }
    }
  }, [closeAnyActiveElement])

  // HACK
  // expo-video doesn't like it when you try and move a `player` to another `VideoView`. Instead, we need to actually
  // unregister that player to let the new screen register it. This is only a problem on Android, so we only need to
  // apply it there.
  // The `state` event should only fire whenever we push or pop to a screen, and should not fire consecutively quickly.
  // To be certain though, we will also dedupe these calls.
  const navigation = useNavigation()
  const dedupe = useDedupe(1000)
  useEffect(() => {
    if (!IS_ANDROID) return
    const onFocusOrBlur = () => {
      setTimeout(() => {
        dedupe(updateActiveViewAsync)
      }, 500)
    }
    navigation.addListener('state', onFocusOrBlur)
    return () => {
      navigation.removeListener('state', onFocusOrBlur)
    }
  }, [dedupe, navigation])

  const drawerLayout = useCallback(
    ({children}: {children: React.ReactNode}) => (
      <DrawerLayout>{children}</DrawerLayout>
    ),
    [],
  )

  return (
    <>
      <View style={[a.h_full]}>
        <ErrorBoundary
          style={{paddingTop: insets.top, paddingBottom: insets.bottom}}>
          <TabsNavigator layout={drawerLayout} />
        </ErrorBoundary>
      </View>
      <Composer />
      <MutedWordsDialog />
      <SigninDialog />
      <EmailDialog />
      <AgeAssuranceRedirectDialog />
      <InAppBrowserConsentDialog />
      <LinkWarningDialog />
      <Lightbox />
      <NuxDialogs />
      <GlobalReportDialog />
      <GlobalAtmosphereFirstActionWelcomeDialog />

      {/* Until policy update has been completed by the user, don't render anything that is portaled */}
      {policyUpdateState.completed && (
        <>
          <PortalOutlet />
          <BottomSheetOutlet />
        </>
      )}

      <PolicyUpdateOverlayPortalOutlet />
    </>
  )
}

function DrawerLayout({children}: {children: React.ReactNode}) {
  const t = useTheme()
  const isDrawerOpen = useIsDrawerOpen()
  const setIsDrawerOpen = useSetDrawerOpen()
  const isDrawerSwipeDisabled = useIsDrawerSwipeDisabled()
  const winDim = useWindowDimensions()
  const {gtMobile} = useBreakpoints()
  const hasTabletSidebar = gtMobile

  const canGoBack = useNavigationState(state => !isStateAtTabRoot(state))
  const {hasSession} = useSession()

  const swipeEnabled =
    !hasTabletSidebar && !canGoBack && hasSession && !isDrawerSwipeDisabled

  useEffect(() => {
    if (hasTabletSidebar && isDrawerOpen) {
      setIsDrawerOpen(false)
    }
  }, [hasTabletSidebar, isDrawerOpen, setIsDrawerOpen])

  const renderDrawerContent = useCallback(() => <LazyDrawerContent />, [])
  const onOpenDrawer = useCallback(
    () => setIsDrawerOpen(true),
    [setIsDrawerOpen],
  )
  const onCloseDrawer = useCallback(
    () => setIsDrawerOpen(false),
    [setIsDrawerOpen],
  )

  return (
    <Drawer
      renderDrawerContent={renderDrawerContent}
      drawerStyle={[
        {width: Math.min(400, winDim.width * 0.8)},
        /*
         * The library defaults to white, which shows for the frames between
         * a swipe starting and the hidden Activity becoming visible.
         */
        t.atoms.bg,
      ]}
      configureGestureHandler={handler => {
        if (swipeEnabled) {
          if (isDrawerOpen) {
            return {...handler, activeOffsetX: [-1, 1]}
          } else {
            return {
              ...handler,
              /*
               * Any movement to the left is a pager swipe, so fail the drawer
               * gesture immediately.
               */
              failOffsetX: -1,
              /*
               * Don't rush declaring that a movement to the right is a drawer
               * swipe. It could be a vertical scroll, or a slow horizontal
               * carousel swipe. On Android a child's `block` relation only
               * holds the drawer off once the native scroll has activated,
               * which on a slow swipe doesn't happen until movement crosses
               * the native touch slop (~8-16px). Activating the drawer below
               * that lets a slow carousel swipe pop the drawer open (APP-2119),
               * so require more travel before claiming on Android.
               */
              activeOffsetX: IS_ANDROID ? 20 : 5,
            }
          }
        } else {
          /*
           * Fail the gesture immediately and skip the edge peek on touch-down.
           * This seems more reliable than the `swipeEnabled` prop alone, which
           * may freeze after toggling off/on.
           */
          return {
            ...handler,
            onBegin: undefined,
            failOffsetX: [0, 0],
            failOffsetY: [0, 0],
          }
        }
      }}
      open={isDrawerOpen && !hasTabletSidebar}
      onOpen={onOpenDrawer}
      onClose={onCloseDrawer}
      swipeEdgeWidth={winDim.width}
      swipeMinVelocity={100}
      swipeMinDistance={10}
      drawerType={IS_IOS ? 'slide' : 'front'}
      overlayStyle={{
        backgroundColor: select(t.name, {
          light: 'rgba(0, 57, 117, 0.1)',
          dark: IS_ANDROID
            ? 'rgba(16, 133, 254, 0.1)'
            : 'rgba(1, 82, 168, 0.1)',
          dim: 'rgba(10, 13, 16, 0.8)',
        }),
      }}>
      {children}
    </Drawer>
  )
}

/**
 * Keeps the closed drawer out of the startup commit: hidden Activity content
 * renders at idle priority, and its effects wait until it's shown.
 */
function LazyDrawerContent() {
  /*
   * Works around a React bug where components in a hidden Activity keep stale
   * context. Without this, changing the theme while the drawer is closed
   * leaves parts of it in the old colors.
   *
   * A hidden Activity renders in a later pass, which can't tell which contexts
   * changed, so React has to mark every consumer inside before deferring it.
   * It skips that if a parent has already propagated the change, but that
   * parent only marked the first consumer on each path. Consumers nested below
   * the first one are then missed if there's a memoized element in between.
   *
   * The compiler causes this by caching the `<Activity>` element: React bails
   * out on the Activity, which makes it that parent. Opting out creates a new
   * element every render, so there's no bailout and every consumer is marked.
   *
   * That only helps if this component re-renders when the context changes, so
   * `useTheme` subscribes it to the theme. Other contexts can still go stale.
   *
   * Remove once React includes the fix, in both react-dom and the renderer
   * bundled with react-native (which has its own copy).
   * https://github.com/facebook/react/pull/38547
   */
  'use no memo'
  useTheme()

  const isDrawerOpen = useIsDrawerOpen()
  const progress = useDrawerProgress()
  const [isOnScreen, setIsOnScreen] = useState(false)
  const inviteFriendsControl = useDialogControl()

  /*
   * Progress leaves 0 on the UI thread as soon as the drawer moves (edge peek,
   * swipe or tap), and only returns to 0 once it's fully closed. The open
   * state alone flips too late for a swipe and too early on close.
   */
  useAnimatedReaction(
    () => progress.get() > 0,
    (onScreen, prev) => {
      if (onScreen !== prev) {
        scheduleOnRN(setIsOnScreen, onScreen)
      }
    },
  )

  return (
    <>
      <Activity mode={isDrawerOpen || isOnScreen ? 'visible' : 'hidden'}>
        <DrawerContent inviteFriendsControl={inviteFriendsControl} />
      </Activity>
      {/* Outside the Activity, as the drawer closes while it's open */}
      <InviteFriendsDialog control={inviteFriendsControl} />
    </>
  )
}

export function Shell() {
  const t = useTheme()
  const aa = useAgeAssurance()
  const {currentAccount} = useSession()
  const fullyExpandedCount = useDialogFullyExpandedCountContext()
  const {gtMobile} = useBreakpoints()

  useIntentHandler()
  useOTAUpdateRecovery()

  useEffect(() => {
    setSystemUITheme('theme', t)
  }, [t])

  return (
    <View testID="mobileShellView" style={[a.h_full, t.atoms.bg]}>
      <StatusBar
        animated
        hidden={false}
        verticalBarBehaviorIOS={gtMobile ? 'automatic' : 'disabled'}
        style={
          t.name !== 'light' ||
          (IS_IOS && !IS_LIQUID_GLASS && fullyExpandedCount > 0)
            ? 'light'
            : 'dark'
        }
      />
      <NavigationBar
        hidden={false}
        style={t.name !== 'light' ? 'light' : 'dark'}
      />
      {currentAccount?.status === 'takendown' ? (
        <TakendownNavigator />
      ) : currentAccount?.status === 'deactivated' ? (
        <Deactivated />
      ) : (
        <>
          {aa.state.error === 'account-data' ? (
            <DataUnavailableScreen />
          ) : aa.state.access === aa.Access.None ? (
            <NoAccessScreen />
          ) : (
            <RoutesContainer>
              <ShellInner />
            </RoutesContainer>
          )}

          <RedirectOverlay />
        </>
      )}

      <PassiveAnalytics />
    </View>
  )
}
