import {type AddMediaInput} from '#/features/composer/store/types'

export type OpenCameraBtnProps = {
  disabled?: boolean
  onAdd: (next: AddMediaInput[]) => void
}
