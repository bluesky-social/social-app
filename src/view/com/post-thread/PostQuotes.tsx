import {useCallback, useEffect, useRef, useState} from 'react'
import {msg} from '@lingui/core/macro'
import {useLingui} from '@lingui/react'

import {type EnhancedPost, useEnhancer} from '#/lib/enhance'
import {useInitialNumToRender} from '#/lib/hooks/useInitialNumToRender'
import {usePostViewTracking} from '#/lib/hooks/usePostViewTracking'
import {cleanError} from '#/lib/strings/errors'
import {logger} from '#/logger'
import {
  fetchNextNonEmptyPage,
  type QuotesSort,
  usePostQuotesQuery,
} from '#/state/queries/post-quotes'
import {useResolveUriQuery} from '#/state/queries/resolve-uri'
import {Post} from '#/view/com/post/Post'
import {ListFooter, ListMaybePlaceholder} from '#/components/Lists'
import {app} from '#/lexicons'
import * as bsky from '#/types/bsky'
import {List} from '../util/List'

function renderItem({item, index}: {item: EnhancedPost; index: number}) {
  return <Post post={item} hideTopBorder={index === 0} />
}

function keyExtractor(item: EnhancedPost) {
  return item.uri
}

export function PostQuotes({
  uri,
  quoteSort,
  active,
}: {
  uri: string
  quoteSort: QuotesSort
  /** When false (an unselected pager tab), the list doesn't fetch yet. */
  active: boolean
}) {
  const {_} = useLingui()
  const initialNumToRender = useInitialNumToRender()
  const [isPTRing, setIsPTRing] = useState(false)
  const trackPostView = usePostViewTracking('PostQuotes', quoteSort)
  const pendingPostViews = useRef(
    new Map<string, app.bsky.feed.defs.PostView>(),
  )

  const {
    data: resolvedUri,
    error: resolveError,
    isLoading: isLoadingUri,
  } = useResolveUriQuery(uri)
  const enhance = useEnhancer()
  const {
    data,
    isLoading: isLoadingQuotes,
    isFetched,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    error,
    refetch,
  } = usePostQuotesQuery(resolvedUri?.uri, {
    quoteSort,
    enabled: active,
    select: enhance.paginated.posts,
  })

  const isError = Boolean(resolveError || error)

  const quotes =
    data?.filter(post => bsky.isType(app.bsky.feed.post, post.record)) ?? []

  useEffect(() => {
    if (active && pendingPostViews.current.size > 0) {
      const quoteUris = new Set(quotes.map(post => post.uri))
      for (const post of pendingPostViews.current.values()) {
        if (quoteUris.has(post.uri)) trackPostView(post)
      }
      pendingPostViews.current.clear()
    }
  }, [active, quotes, trackPostView])

  const onRefresh = useCallback(async () => {
    setIsPTRing(true)
    try {
      await refetch()
    } catch (err) {
      logger.error('Failed to refresh quotes', {message: err})
    }
    setIsPTRing(false)
  }, [refetch, setIsPTRing])

  const onEndReached = useCallback(async () => {
    if (isFetchingNextPage || !hasNextPage || isError) return
    try {
      await fetchNextNonEmptyPage(fetchNextPage, data?.length ?? 0)
    } catch (err) {
      logger.error('Failed to load more quotes', {message: err})
    }
  }, [isFetchingNextPage, hasNextPage, isError, fetchNextPage, data])

  if (quotes.length < 1) {
    return (
      <ListMaybePlaceholder
        // A tab that hasn't fetched yet shows loading, not "No quotes yet".
        isLoading={
          isLoadingUri || isLoadingQuotes || (!!resolvedUri && !isFetched)
        }
        isError={isError}
        emptyType="results"
        emptyTitle={_(msg`No quotes yet`)}
        emptyMessage={_(
          msg`Nobody has quoted this yet. Maybe you should be the first!`,
        )}
        errorMessage={cleanError(resolveError || error)}
        sideBorders={false}
      />
    )
  }

  // loaded
  // =
  return (
    <List
      data={quotes}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      refreshing={isPTRing}
      onRefresh={onRefresh}
      onEndReached={onEndReached}
      onEndReachedThreshold={4}
      onItemSeen={(post: EnhancedPost) => {
        if (active) {
          trackPostView(post)
        } else {
          pendingPostViews.current.set(post.uri, post)
        }
      }}
      ListFooterComponent={
        <ListFooter
          isFetchingNextPage={isFetchingNextPage}
          error={cleanError(error)}
          onRetry={fetchNextPage}
          showEndMessage
          endMessageText={_(msg`That's all, folks!`)}
        />
      }
      desktopFixedHeight
      initialNumToRender={initialNumToRender}
      windowSize={11}
      sideBorders={false}
    />
  )
}
