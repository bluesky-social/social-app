import {createContext, useContext} from 'react'

const FeedVideoScopeContext = createContext<string | undefined>(undefined)
FeedVideoScopeContext.displayName = 'FeedVideoScopeContext'

/**
 * Gives the videos in a feed that feed's video scope, which native uses to
 * pick the active video and to match them with their preload queue.
 */
export function FeedVideoScopeProvider({
  scope,
  children,
}: {
  scope: string | undefined
  children: React.ReactNode
}) {
  return <FeedVideoScopeContext value={scope}>{children}</FeedVideoScopeContext>
}

/**
 * The video scope of the feed this is in, if any. Outside a feed, videos use
 * the library's default scope.
 */
export function useFeedVideoScope() {
  return useContext(FeedVideoScopeContext)
}
