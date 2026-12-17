import {useMemo} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {type UriString} from '@atproto/lex'

import {parseAltFromGIFDescription} from '#/lib/gif-alt-text'
import {parseEmbedPlayerFromUrl} from '#/lib/strings/embed-player'
import {cleanError} from '#/lib/strings/errors'
import {
  useResolveGifQuery,
  useResolveLinkQuery,
} from '#/state/queries/resolve-link'
import {ExternalEmbedRemoveBtn} from '#/view/com/composer/ExternalEmbedRemoveBtn'
import {atoms as a, useTheme} from '#/alf'
import {ConstrainedImage} from '#/components/images/AutoSizedImage'
import {Loader} from '#/components/Loader'
import {AtCard} from '#/components/Post/Embed/AtCard'
import {getAtCardProvider} from '#/components/Post/Embed/AtCard/providers'
import {
  AtmosphereEmbed,
  getAtmosphereEmbedContent,
} from '#/components/Post/Embed/AtmosphereEmbed'
import {ExternalEmbed} from '#/components/Post/Embed/ExternalEmbed'
import {GifEmbed} from '#/components/Post/Embed/ExternalEmbed/Gif'
import {ModeratedFeedEmbed} from '#/components/Post/Embed/FeedEmbed'
import {JoinRequestEmbed} from '#/components/Post/Embed/JoinRequestEmbed'
import {ModeratedListEmbed} from '#/components/Post/Embed/ListEmbed'
import {StandardSiteEmbed} from '#/components/Post/Embed/StandardSiteEmbed'
import {isStandardSiteEmbed} from '#/components/Post/Embed/StandardSiteEmbed/utils'
import {Embed as StarterPackEmbed} from '#/components/StarterPack/StarterPackCard'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {type Gif} from '#/features/gifPicker/types'

export const ExternalEmbedGif = ({
  onRemove,
  gif,
}: {
  onRemove: () => void
  gif: Gif
}) => {
  const t = useTheme()
  const {data, error} = useResolveGifQuery(gif)
  const linkInfo = useMemo(
    () =>
      data && {
        title: data.title ?? data.uri,
        uri: data.uri as UriString,
        description: data.description ?? '',
        thumb: data.thumb?.source.path as UriString | undefined,
      },
    [data],
  )

  const gifEmbed = useMemo(() => {
    if (!linkInfo) return undefined
    const params = parseEmbedPlayerFromUrl(linkInfo.uri)
    if (params?.source !== 'tenor' && params?.source !== 'klipy') {
      return undefined
    }
    const parsedAlt = parseAltFromGIFDescription(linkInfo.description)
    return {
      params,
      altText: parsedAlt.alt,
      isPreferredAltText: parsedAlt.isPreferred,
    }
  }, [linkInfo])

  const loadingAspectRatio = (() => {
    const dims = gif.media_formats.gif?.dims
    if (dims && dims[0] > 0 && dims[1] > 0) {
      return Math.max(dims[0] / dims[1], 1 / 2)
    }
    return 16 / 9
  })()

  return (
    <View style={[a.overflow_hidden, t.atoms.border_contrast_medium]}>
      {linkInfo && gifEmbed ? (
        <View style={{pointerEvents: 'auto'}}>
          <GifEmbed
            params={gifEmbed.params}
            thumb={linkInfo.thumb}
            altText={gifEmbed.altText}
            isPreferredAltText={gifEmbed.isPreferredAltText}
            hideAlt>
            <ExternalEmbedRemoveBtn onRemove={onRemove} />
          </GifEmbed>
        </View>
      ) : linkInfo ? (
        <>
          <View style={{pointerEvents: 'auto'}}>
            <ExternalEmbed link={linkInfo} hideAlt />
          </View>
          <ExternalEmbedRemoveBtn onRemove={onRemove} />
        </>
      ) : error ? (
        <>
          <Container style={[a.align_start, a.p_md, a.gap_xs]}>
            <Text numberOfLines={1} style={t.atoms.text_contrast_high}>
              {gif.url}
            </Text>
            <Text numberOfLines={2} style={[{color: t.palette.negative_400}]}>
              {cleanError(error)}
            </Text>
          </Container>
          <ExternalEmbedRemoveBtn onRemove={onRemove} />
        </>
      ) : (
        <ConstrainedImage
          aspectRatio={loadingAspectRatio}
          minMobileAspectRatio={14 / 9}>
          <Container style={[a.flex_1, a.rounded_md, a.py_0]}>
            <Loader size="xl" />
            <ExternalEmbedRemoveBtn onRemove={onRemove} />
          </Container>
        </ConstrainedImage>
      )}
    </View>
  )
}

export const ExternalEmbedLink = ({
  uri,
  hasQuote,
  onRemove,
}: {
  uri: UriString
  hasQuote: boolean
  onRemove: () => void
}) => {
  const t = useTheme()
  const ax = useAnalytics()
  const atmosphereEnabled = ax.features.enabled(
    ax.features.PostAtmosphereEmbedEnable,
  )
  const {data, error} = useResolveLinkQuery(uri)
  const linkComponent = useMemo(() => {
    if (data) {
      if (data.type === 'external') {
        if (atmosphereEnabled) {
          // Matches what the feed renders once the post is published.
          const external = {
            uri,
            title: data.title || uri,
            description: data.description,
            thumb: data.thumb?.source.path as UriString | undefined,
          }
          const content = getAtmosphereEmbedContent({external, data: data.data})
          if (content) {
            return (
              <AtmosphereEmbed
                content={content}
                external={external}
                style={a.mt_0}
              />
            )
          }
        }
        const atProvider = getAtCardProvider(uri)
        if (
          (data.view && isStandardSiteEmbed(data.view.external)) ||
          atProvider
        ) {
          const Card = atProvider ? AtCard : StandardSiteEmbed
          return (
            <Card
              preview
              authorDid={data.authorDid}
              view={{
                ...data.view?.external,
                title: data.view?.external?.title || data.title || uri,
                uri,
                description:
                  data.view?.external?.description || data.description,
                // prefer opengraph data to atproto record-derived image
                thumb: (data.thumb?.source.path ||
                  data.view?.external?.thumb) as UriString | undefined,
              }}
            />
          )
        }
        return (
          <ExternalEmbed
            link={{
              title: data.title || uri,
              uri,
              description: data.description,
              thumb: data.thumb?.source.path as UriString | undefined,
            }}
            hideAlt
          />
        )
      } else if (data.type === 'chat-invite') {
        return <JoinRequestEmbed code={data.code} preview={data.view} />
      } else if (data.kind === 'feed') {
        return (
          <ModeratedFeedEmbed
            embed={{
              type: 'feed',
              view: {
                $type: 'app.bsky.feed.defs#generatorView',
                ...data.view,
              },
            }}
          />
        )
      } else if (data.kind === 'list') {
        return (
          <ModeratedListEmbed
            embed={{
              type: 'list',
              view: {
                $type: 'app.bsky.graph.defs#listView',
                ...data.view,
              },
            }}
          />
        )
      } else if (data.kind === 'starter-pack') {
        return <StarterPackEmbed starterPack={data.view} />
      }
    }
  }, [data, uri, atmosphereEnabled])

  if (data?.type === 'record' && hasQuote) {
    // This is not currently supported by the data model so don't preview it.
    return null
  }

  return (
    <View style={[a.mb_xl, a.overflow_hidden, t.atoms.border_contrast_medium]}>
      {linkComponent ? (
        <View style={{pointerEvents: 'none'}}>{linkComponent}</View>
      ) : error ? (
        <Container style={[a.align_start, a.p_md, a.gap_xs]}>
          <Text numberOfLines={1} style={t.atoms.text_contrast_high}>
            {uri}
          </Text>
          <Text numberOfLines={2} style={[{color: t.palette.negative_400}]}>
            {cleanError(error)}
          </Text>
        </Container>
      ) : (
        <Container>
          <Loader size="xl" />
        </Container>
      )}
      <ExternalEmbedRemoveBtn onRemove={onRemove} />
    </View>
  )
}

function Container({
  style,
  children,
}: {
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.rounded_sm,
        a.border,
        a.align_center,
        a.justify_center,
        a.py_5xl,
        t.atoms.bg_contrast_25,
        t.atoms.border_contrast_medium,
        style,
      ]}>
      {children}
    </View>
  )
}
