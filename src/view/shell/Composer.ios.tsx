import {useEffect, useState} from 'react'
import {Modal, StatusBar, View} from 'react-native'
import {SafeAreaProvider} from 'react-native-safe-area-context'

import {useComposerState} from '#/state/shell/composer'
import {ComposePost, useComposerCancelRef} from '#/view/com/composer/Composer'
import {atoms as a, BreakpointWidthContext, useTheme} from '#/alf'
import {SheetCompatProvider as TooltipSheetCompatProvider} from '#/components/Tooltip'
import {IS_IPAD, IS_LIQUID_GLASS} from '#/env'
import {EditPostComposer} from '#/features/editPost/EditPostComposer'

export function Composer() {
  const t = useTheme()
  const state = useComposerState()
  const ref = useComposerCancelRef()
  const [width, setWidth] = useState<number>()

  const open = !!state

  useEffect(() => {
    if (open && !IS_LIQUID_GLASS) {
      const entry = StatusBar.pushStackEntry({
        barStyle: 'light-content',
        animated: true,
      })
      return () => StatusBar.popStackEntry(entry)
    }
  }, [open])

  return (
    <Modal
      aria-modal
      accessibilityViewIsModal
      visible={open}
      presentationStyle={IS_IPAD ? 'formSheet' : 'pageSheet'}
      supportedOrientations={
        IS_IPAD
          ? [
              'portrait',
              'portrait-upside-down',
              'landscape-left',
              'landscape-right',
            ]
          : ['portrait']
      }
      animationType="slide"
      onRequestClose={() => ref.current?.onPressCancel()}
      backdropColor="transparent">
      <ComposerSafeArea>
        <View
          onLayout={evt => setWidth(evt.nativeEvent.layout.width)}
          style={[a.flex_1, t.atoms.bg]}>
          <BreakpointWidthContext value={width}>
            <TooltipSheetCompatProvider>
              {state?.editPost ? (
                <EditPostComposer cancelRef={ref} post={state.editPost} />
              ) : (
                <ComposePost
                  cancelRef={ref}
                  replyTo={state?.replyTo}
                  onPost={state?.onPost}
                  onPostSuccess={state?.onPostSuccess}
                  quote={state?.quote}
                  quoteUri={state?.quoteUri}
                  mention={state?.mention}
                  text={state?.text}
                  imageUris={state?.imageUris}
                  videoUri={state?.videoUri}
                />
              )}
            </TooltipSheetCompatProvider>
          </BreakpointWidthContext>
        </View>
      </ComposerSafeArea>
    </Modal>
  )
}

function ComposerSafeArea({children}: {children: React.ReactNode}) {
  return IS_IPAD ? <SafeAreaProvider>{children}</SafeAreaProvider> : children
}
