import {memo} from 'react'

import {type ShareMenuItemsProps} from './ShareMenuItems.types'
import {ShareSheetItems} from './ShareSheetItems'

let ShareMenuItems = (props: ShareMenuItemsProps): React.ReactNode => {
  return <ShareSheetItems {...props} />
}
ShareMenuItems = memo(ShareMenuItems)
export {ShareMenuItems}
