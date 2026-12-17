import {type PressableProps, type StyleProp, type ViewStyle} from 'react-native'
import {type RichText as RichTextAPI} from '@bsky/sdk/richtext'

import {type Shadow} from '#/state/cache/post-shadow'
import {type ThreadItemPostNumbering} from '#/screens/PostThread/components/ThreadItemPostNumber'
import {type app} from '#/lexicons'

export interface ShareMenuItemsProps {
  testID: string
  post: Shadow<app.bsky.feed.defs.PostView>
  record: app.bsky.feed.post.Main
  richText: RichTextAPI
  style?: StyleProp<ViewStyle>
  hitSlop?: PressableProps['hitSlop']
  size?: 'lg' | 'md' | 'sm'
  timestamp: string
  threadgateRecord?: app.bsky.feed.threadgate.Main
  /**
   * Where the post sits in its author's thread, shown as "3/5" when it's
   * shared as an image.
   */
  postNumbering?: ThreadItemPostNumbering
  onShare: () => void
  logContext: 'FeedItem' | 'PostThreadItem' | 'Post' | 'ImmersiveVideo'
}
