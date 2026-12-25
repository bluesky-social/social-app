import {type PasteEventPayload, TextInputWrapper} from 'expo-paste-input'
import {useLingui} from '@lingui/react/macro'

import {isUriImage} from '#/lib/media/util'

/** Native: catches images and stickers pasted into the wrapped input. */
export function MediaPasteTarget({
  onPhotoPasted,
  onError,
  children,
}: {
  isActive: boolean
  onPhotoPasted: (uri: string) => void
  onError: (message: string) => void
  children: React.ReactNode
}) {
  const {t: l} = useLingui()

  const onPaste = (payload: PasteEventPayload) => {
    if (payload.type === 'unsupported') {
      onError(l`Unsupported clipboard content`)
      return
    }
    if (payload.type === 'images') {
      for (const uri of payload.uris) {
        if (isUriImage(uri)) onPhotoPasted(uri)
      }
    }
  }

  return <TextInputWrapper onPaste={onPaste}>{children}</TextInputWrapper>
}
