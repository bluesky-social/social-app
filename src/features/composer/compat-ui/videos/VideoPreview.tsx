import {useRef} from 'react'
import {View} from 'react-native'
import {Image} from 'expo-image'
import {BlueskyVideoView} from '@bsky.app/video'

import {useAutoplayDisabled} from '#/state/preferences'
import {atoms as a} from '#/alf'
import {ConstrainedImage} from '#/components/images/AutoSizedImage'
import {PlayButtonIcon} from '#/components/video/PlayButtonIcon'
import {ExternalEmbedRemoveBtn} from '#/features/composer/compat-ui/ExternalEmbedRemoveBtn'
import {type PostMediaVideo} from '#/features/composer/store/types'
import {VideoTranscodeBackdrop} from './VideoTranscodeBackdrop'

/**
 * Previews the video's source; the store doesn't expose the compressed output.
 */
export function VideoPreview({
  video,
  clear,
  isActivePost,
}: {
  video: PostMediaVideo
  isActivePost: boolean
  clear: () => void
}) {
  const playerRef = useRef<BlueskyVideoView>(null)
  const autoplayDisabled = useAutoplayDisabled()

  let aspectRatio: number | undefined
  const width = video.prepared?.width ?? video.width
  const height = video.prepared?.height ?? video.height
  if (width && height) {
    const raw = width / height
    if (!Number.isNaN(raw)) {
      aspectRatio = raw
    }
  }

  let constrained: number | undefined
  if (aspectRatio !== undefined) {
    const ratio = 1 / 2 // max of 1:2 ratio in feeds
    constrained = Math.max(aspectRatio, ratio)
  }

  return (
    <View style={[a.pt_xs]}>
      <ConstrainedImage
        aspectRatio={constrained || 1}
        minMobileAspectRatio={14 / 9}>
        <View style={[a.flex_1, {backgroundColor: 'black'}]}>
          <View style={[a.absolute, a.inset_0]}>
            <VideoTranscodeBackdrop uri={video.uri} />
          </View>
          {isActivePost && (
            <>
              {video.mimeType === 'image/gif' ? (
                <Image
                  style={[a.flex_1]}
                  autoplay={!autoplayDisabled}
                  source={{uri: video.uri}}
                  accessibilityIgnoresInvertColors
                  cachePolicy="none"
                  contentFit="contain"
                />
              ) : (
                <BlueskyVideoView
                  url={video.uri}
                  autoplay={!autoplayDisabled}
                  beginMuted={true}
                  forceTakeover={true}
                  ref={playerRef}
                />
              )}
            </>
          )}
          <ExternalEmbedRemoveBtn onRemove={clear} />
          {autoplayDisabled && (
            <View
              style={[a.absolute, a.inset_0, a.justify_center, a.align_center]}>
              <PlayButtonIcon />
            </View>
          )}
        </View>
      </ConstrainedImage>
    </View>
  )
}
