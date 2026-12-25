import {useState} from 'react'
import {View} from 'react-native'
import {Trans} from '@lingui/react/macro'

import {logger} from '#/logger'
import {useAutoplayDisabled} from '#/state/preferences'
import {atoms as a} from '#/alf'
import {ConstrainedImage} from '#/components/images/AutoSizedImage'
import {Text} from '#/components/Typography'
import {PlayButtonIcon} from '#/components/video/PlayButtonIcon'
import {ExternalEmbedRemoveBtn} from '#/features/composer/compat-ui/ExternalEmbedRemoveBtn'
import {type PostMediaVideo} from '#/features/composer/store/types'

/**
 * Previews the video's source; the store doesn't expose the compressed output.
 */
export function VideoPreview({
  video,
  clear,
}: {
  video: PostMediaVideo
  isActivePost: boolean
  clear: () => void
}) {
  // TODO: figure out how to pause a GIF for reduced motion
  // it's not possible using an img tag -sfn
  const autoplayDisabled = useAutoplayDisabled()
  const [previewFailed, setPreviewFailed] = useState(false)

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
          {video.mimeType === 'image/gif' ? (
            <img
              src={video.uri}
              style={{width: '100%', height: '100%', objectFit: 'contain'}}
              alt="GIF"
            />
          ) : previewFailed ? (
            <View style={[a.flex_1, a.justify_center, a.align_center, a.px_lg]}>
              <Text
                style={[
                  a.text_sm,
                  a.leading_snug,
                  a.text_center,
                  {color: 'white'},
                ]}>
                <Trans>
                  This video can’t be previewed in your browser. It will still
                  be uploaded.
                </Trans>
              </Text>
            </View>
          ) : (
            <>
              <video
                src={video.uri}
                style={{width: '100%', height: '100%', objectFit: 'contain'}}
                autoPlay={!autoplayDisabled}
                loop
                muted
                playsInline
                onError={e => {
                  /*
                   * A preview render failure must not remove the video. The
                   * upload is already in flight, and clearing here aborts it
                   * even though the compressed file may be perfectly valid.
                   */
                  const mediaError = e.currentTarget.error
                  logger.error('Video preview failed to render', {
                    safeMessage: mediaError
                      ? `code ${mediaError.code}: ${mediaError.message}`
                      : 'unknown media error',
                  })
                  setPreviewFailed(true)
                }}
              />
              {autoplayDisabled && (
                <View
                  style={[
                    a.absolute,
                    a.inset_0,
                    a.justify_center,
                    a.align_center,
                  ]}>
                  <PlayButtonIcon />
                </View>
              )}
            </>
          )}
          <ExternalEmbedRemoveBtn onRemove={clear} />
        </View>
      </ConstrainedImage>
    </View>
  )
}
