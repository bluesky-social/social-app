import Animated, {FadeIn} from 'react-native-reanimated'
import {Image} from 'expo-image'
import {type VideoThumbnail} from 'expo-video'
import {type QueryClient, useQuery} from '@tanstack/react-query'

import {generateVideoThumbnail} from '#/lib/media/video/thumbnail'
import {atoms as a} from '#/alf'

export const RQKEY = 'video-thumbnail'

export function clearThumbnailCache(queryClient: QueryClient) {
  for (const [, thumbnail] of queryClient.getQueriesData<VideoThumbnail>({
    queryKey: [RQKEY],
  })) {
    thumbnail?.release()
  }
  queryClient.removeQueries({queryKey: [RQKEY]})
}

export function VideoTranscodeBackdrop({uri}: {uri: string}) {
  const {data: thumbnail} = useQuery({
    queryKey: [RQKEY, uri],
    queryFn: async ({signal}) => {
      /*
       * expo-image on iOS ignores blurRadius for native image refs, so a tiny
       * frame scaled up stands in for the blur there.
       */
      const result = await generateVideoThumbnail(uri, {maxSize: 32})
      if (signal.aborted) {
        result.release()
        throw new Error('Thumbnail generation canceled')
      }
      return result
    },
  })

  return (
    thumbnail && (
      <Animated.View style={a.flex_1} entering={FadeIn}>
        <Image
          style={a.flex_1}
          source={thumbnail}
          cachePolicy="none"
          accessibilityIgnoresInvertColors
          blurRadius={15}
          contentFit="cover"
        />
      </Animated.View>
    )
  )
}
