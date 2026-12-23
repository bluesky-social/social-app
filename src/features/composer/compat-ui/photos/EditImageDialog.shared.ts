import type * as Dialog from '#/components/Dialog'
import {type PostMediaImageSource} from '#/features/composer/store/types'

export type EditImageDialogProps = {
  control: Dialog.DialogOuterProps['control']
  /** The source to crop from: the image's original when it has been edited. */
  image?: Pick<PostMediaImageSource, 'uri'>
  /** Whether the image currently shows an edit, so it can be reset. */
  isEdited?: boolean
  /** The edited source, or undefined to reset to the original. */
  onChange: (next: PostMediaImageSource | undefined) => void
  aspectRatio?: number
  circularCrop?: boolean
}
