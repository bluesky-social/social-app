import {Suspense, useEffect} from 'react'
import {StatusBar} from 'react-native'
import Animated, {
  Easing,
  SlideInDown,
  SlideOutDown,
} from 'react-native-reanimated'

import {useComposerState} from '#/state/shell/composer'
import {ComposePost} from '#/view/com/composer/Composer'
import {atoms as a, useTheme} from '#/alf'
import {
  CompatComposePost,
  CompatComposerFallback,
  usePreloadCompatComposer,
} from '#/features/composer/compat-ui/lazy'
import {EditPostComposer} from '#/features/editPost/EditPostComposer'
import {useCompatComposerEnabled} from '#/storage/hooks/compat-composer'

export function Composer() {
  const state = useComposerState()
  const t = useTheme()
  const [compatComposerEnabled] = useCompatComposerEnabled()
  usePreloadCompatComposer(compatComposerEnabled)
  const NewPostComposer = compatComposerEnabled
    ? CompatComposePost
    : ComposePost

  const open = !!state

  useEffect(() => {
    if (open) {
      const entry = StatusBar.pushStackEntry({
        barStyle: t.name !== 'light' ? 'light-content' : 'dark-content',
        animated: true,
      })
      return () => StatusBar.popStackEntry(entry)
    }
  }, [open, t.name])

  if (!open) {
    return null
  }

  return (
    <Animated.View
      style={[a.absolute, a.inset_0, t.atoms.bg]}
      entering={SlideInDown.duration(300).easing(Easing.out(Easing.exp))}
      exiting={SlideOutDown.duration(200).easing(Easing.in(Easing.quad))}
      aria-modal
      accessibilityViewIsModal>
      {state.editPost ? (
        <EditPostComposer post={state.editPost} />
      ) : (
        <Suspense fallback={<CompatComposerFallback />}>
          <NewPostComposer
            replyTo={state.replyTo}
            onPost={state.onPost}
            onPostSuccess={state.onPostSuccess}
            quote={state.quote}
            quoteUri={state.quoteUri}
            mention={state.mention}
            text={state.text}
            topic={state.topic}
            imageUris={state.imageUris}
            videoUri={state.videoUri}
            openGallery={state.openGallery}
          />
        </Suspense>
      )}
    </Animated.View>
  )
}
