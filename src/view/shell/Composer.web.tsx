import {Suspense} from 'react'
import {StyleSheet, View} from 'react-native'
import * as DismissableLayer from '@radix-ui/react-dismissable-layer'
import * as FocusGuards from '@radix-ui/react-focus-guards'
import * as FocusScope from '@radix-ui/react-focus-scope'
import {RemoveScrollBar} from 'react-remove-scroll-bar'

import {useA11y} from '#/state/a11y'
import {type ComposerOpts, useComposerState} from '#/state/shell/composer'
import {ComposePost, useComposerCancelRef} from '#/view/com/composer/Composer'
import {atoms as a, flatten, useBreakpoints, useTheme} from '#/alf'
import {
  CompatComposePost,
  CompatComposerFallback,
  usePreloadCompatComposer,
} from '#/features/composer/compat-ui/lazy'
import {EditPostComposer} from '#/features/editPost/EditPostComposer'
import {useCompatComposerEnabled} from '#/storage/hooks/compat-composer'

const BOTTOM_BAR_HEIGHT = 61
const TOP_MARGIN = 50

export function Composer() {
  const state = useComposerState()
  const isActive = !!state
  const [compatComposerEnabled] = useCompatComposerEnabled()
  usePreloadCompatComposer(compatComposerEnabled)

  if (!isActive) {
    return null
  }

  return (
    <>
      <RemoveScrollBar />
      <Inner state={state} />
    </>
  )
}

function Inner({state}: {state: ComposerOpts}) {
  const ref = useComposerCancelRef()
  const [compatComposerEnabled] = useCompatComposerEnabled()
  const NewPostComposer = compatComposerEnabled
    ? CompatComposePost
    : ComposePost
  const t = useTheme()
  const {gtMobile} = useBreakpoints()
  const {reduceMotionEnabled} = useA11y()

  FocusGuards.useFocusGuards()

  return (
    <FocusScope.FocusScope loop trapped asChild>
      <DismissableLayer.DismissableLayer
        role="dialog"
        aria-modal
        style={flatten([
          {position: 'fixed'},
          a.inset_0,
          a.z_10,
          {backgroundColor: '#000c'},
          a.flex,
          a.flex_col,
          a.align_center,
          !reduceMotionEnabled && a.fade_in,
        ])}
        onFocusOutside={evt => evt.preventDefault()}
        onInteractOutside={evt => evt.preventDefault()}
        onDismiss={() => ref.current?.onPressCancel()}
        onPointerDown={evt => {
          if (evt.target === evt.currentTarget) {
            ref.current?.onPressCancel()
          }
        }}>
        <View
          style={[
            styles.container,
            !gtMobile && styles.containerMobile,
            t.atoms.bg,
            t.atoms.border_contrast_medium,
            !reduceMotionEnabled && [
              a.zoom_fade_in,
              {animationDelay: 0.1},
              {animationFillMode: 'backwards'},
            ],
          ]}>
          {state.editPost ? (
            <EditPostComposer cancelRef={ref} post={state.editPost} />
          ) : (
            <Suspense fallback={<CompatComposerFallback />}>
              <NewPostComposer
                cancelRef={ref}
                replyTo={state.replyTo}
                quote={state.quote}
                quoteUri={state.quoteUri}
                onPost={state.onPost}
                onPostSuccess={state.onPostSuccess}
                mention={state.mention}
                text={state.text}
                topic={state.topic}
                imageUris={state.imageUris}
                openGallery={state.openGallery}
              />
            </Suspense>
          )}
        </View>
      </DismissableLayer.DismissableLayer>
    </FocusScope.FocusScope>
  )
}

const styles = StyleSheet.create({
  container: {
    marginTop: TOP_MARGIN,
    maxWidth: 600,
    width: '100%',
    paddingVertical: 0,
    borderRadius: 8,
    marginBottom: 0,
    borderWidth: 1,
    maxHeight: 'calc(100% - (40px * 2))',
    overflow: 'hidden',
  },
  containerMobile: {
    borderRadius: 0,
    marginBottom: BOTTOM_BAR_HEIGHT,
    maxHeight: `calc(100% - ${TOP_MARGIN + BOTTOM_BAR_HEIGHT}px)`,
  },
})
