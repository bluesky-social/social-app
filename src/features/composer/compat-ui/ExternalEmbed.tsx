import {useMemo} from 'react'
import {type StyleProp, View, type ViewStyle} from 'react-native'
import {type UriString} from '@atproto/lex'
import {Trans, useLingui} from '@lingui/react/macro'

import {cleanError} from '#/lib/strings/errors'
import {createEmbedViewRecordFromPost} from '#/state/queries/postgate/util'
import {useResolveGifQuery} from '#/state/queries/resolve-link'
import {atoms as a, useTheme} from '#/alf'
import {
  AtmospherePostEmbed,
  getAtmospherePostEmbedContent,
} from '#/components/atmosphere/AtmospherePostEmbed'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import {ArrowRotateClockwise_Stroke2_Corner0_Rounded as RetryIcon} from '#/components/icons/ArrowRotate'
import {Loader} from '#/components/Loader'
import {QuoteEmbed} from '#/components/Post/Embed'
import {AtCard} from '#/components/Post/Embed/AtCard'
import {getAtCardProvider} from '#/components/Post/Embed/AtCard/providers'
import {ExternalEmbed} from '#/components/Post/Embed/ExternalEmbed'
import {ModeratedFeedEmbed} from '#/components/Post/Embed/FeedEmbed'
import {JoinRequestEmbed} from '#/components/Post/Embed/JoinRequestEmbed'
import {ModeratedListEmbed} from '#/components/Post/Embed/ListEmbed'
import {StandardSiteEmbed} from '#/components/Post/Embed/StandardSiteEmbed'
import {isStandardSiteEmbed} from '#/components/Post/Embed/StandardSiteEmbed/utils'
import {Embed as StarterPackEmbed} from '#/components/StarterPack/StarterPackCard'
import {Text} from '#/components/Typography'
import {useAnalytics} from '#/analytics'
import {ExternalEmbedRemoveBtn} from '#/features/composer/compat-ui/ExternalEmbedRemoveBtn'
import {
  type MediaCardValue,
  type RecordAttachmentValue,
} from '#/features/composer/store/types'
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

  const loadingStyle: ViewStyle = {
    aspectRatio: (() => {
      const dims = gif.media_formats.gif?.dims
      if (dims && dims[0] > 0 && dims[1] > 0) {
        return dims[0] / dims[1]
      }
      return 16 / 9 // Default aspect ratio
    })(),
    width: '100%',
  }

  return (
    <View style={[a.overflow_hidden, t.atoms.border_contrast_medium]}>
      {linkInfo ? (
        <View style={{pointerEvents: 'auto'}}>
          <ExternalEmbed link={linkInfo} hideAlt />
        </View>
      ) : error ? (
        <Container style={[a.align_start, a.p_md, a.gap_xs]}>
          <Text numberOfLines={1} style={t.atoms.text_contrast_high}>
            {gif.url}
          </Text>
          <Text numberOfLines={2} style={[{color: t.palette.negative_400}]}>
            {cleanError(error)}
          </Text>
        </Container>
      ) : (
        <Container style={loadingStyle}>
          <Loader size="xl" />
        </Container>
      )}
      <ExternalEmbedRemoveBtn onRemove={onRemove} />
    </View>
  )
}

/** A resolved link card or chat invite in the media slot. */
export const ExternalEmbedLink = ({
  card,
  onRemove,
  style,
}: {
  card: MediaCardValue
  onRemove: () => void
  style?: StyleProp<ViewStyle>
}) => {
  const t = useTheme()
  const ax = useAnalytics()
  const atmosphereEnabled = ax.features.enabled(
    ax.features.AtmosphereScreenEnable,
  )
  const linkComponent = useMemo(() => {
    if (card.kind === 'chat-invite') {
      return <JoinRequestEmbed code={card.code} preview={card.view} />
    }
    const uri = card.uri as UriString
    if (atmosphereEnabled) {
      // Matches what the feed renders once the post is published.
      const external = {
        uri,
        title: card.title || uri,
        description: card.description,
        thumb: card.thumb?.source.path as UriString | undefined,
      }
      const content = getAtmospherePostEmbedContent({
        external,
        data: card.data,
      })
      if (content) {
        return (
          <AtmospherePostEmbed
            content={content}
            external={external}
            style={a.mt_0}
          />
        )
      }
    }
    const atProvider = getAtCardProvider(uri)
    if ((card.view && isStandardSiteEmbed(card.view.external)) || atProvider) {
      const Card = atProvider ? AtCard : StandardSiteEmbed
      return (
        <Card
          preview
          authorDid={card.authorDid}
          view={{
            ...card.view?.external,
            title: card.view?.external?.title || card.title || uri,
            uri,
            description: card.view?.external?.description || card.description,
            // prefer opengraph data to atproto record-derived image
            thumb: (card.thumb?.source.path || card.view?.external?.thumb) as
              UriString | undefined,
          }}
        />
      )
    }
    return (
      <ExternalEmbed
        link={{
          title: card.title || uri,
          uri,
          description: card.description,
          thumb: card.thumb?.source.path as UriString | undefined,
        }}
        hideAlt
      />
    )
  }, [card, atmosphereEnabled])

  return (
    <View
      style={[
        a.mb_xl,
        a.overflow_hidden,
        t.atoms.border_contrast_medium,
        style,
      ]}>
      <View style={{pointerEvents: 'none'}}>{linkComponent}</View>
      <ExternalEmbedRemoveBtn onRemove={onRemove} />
    </View>
  )
}

/**
 * A resolved record attachment: a quoted post, or a feed, list, or starter
 * pack card.
 */
export const RecordEmbed = ({
  record,
  onRemove,
}: {
  record: RecordAttachmentValue
  /** Omitted when the record can't be removed (an explicit quote). */
  onRemove?: () => void
}) => {
  const t = useTheme()
  let content: React.ReactNode = null
  if (record.kind === 'post') {
    content = record.view ? (
      <QuoteEmbed
        embed={{type: 'post', view: createEmbedViewRecordFromPost(record.view)}}
        linkDisabled
      />
    ) : (
      <View
        style={[a.w_full, a.rounded_md, t.atoms.bg_contrast_25, {height: 68}]}
      />
    )
  } else if (record.kind === 'feed' && record.view) {
    content = (
      <View style={{pointerEvents: 'none'}}>
        <ModeratedFeedEmbed
          embed={{
            type: 'feed',
            view: {$type: 'app.bsky.feed.defs#generatorView', ...record.view},
          }}
        />
      </View>
    )
  } else if (record.kind === 'list' && record.view) {
    content = (
      <View style={{pointerEvents: 'none'}}>
        <ModeratedListEmbed
          embed={{
            type: 'list',
            view: {$type: 'app.bsky.graph.defs#listView', ...record.view},
          }}
        />
      </View>
    )
  } else if (record.kind === 'starter-pack' && record.view) {
    content = (
      <View style={{pointerEvents: 'none'}}>
        <StarterPackEmbed starterPack={record.view} />
      </View>
    )
  }
  return (
    <View style={[a.relative]}>
      {content}
      {onRemove && (
        <ExternalEmbedRemoveBtn onRemove={onRemove} style={{top: 16}} />
      )}
    </View>
  )
}

/** A link still resolving, in either slot or as the pending link. */
export const PendingEmbed = ({
  onRemove,
  style,
}: {
  onRemove?: () => void
  style?: StyleProp<ViewStyle>
}) => {
  return (
    <View style={[a.mb_xl, a.overflow_hidden, style]}>
      <Container>
        <Loader size="xl" />
      </Container>
      {onRemove && <ExternalEmbedRemoveBtn onRemove={onRemove} />}
    </View>
  )
}

/** A link that failed to resolve, with a retry when the failure allows it. */
export const FailedEmbed = ({
  uri,
  message,
  onRetry,
  onRemove,
  style,
}: {
  uri: string
  message: string
  onRetry?: () => void
  onRemove?: () => void
  style?: StyleProp<ViewStyle>
}) => {
  const t = useTheme()
  const {t: l} = useLingui()
  return (
    <View style={[a.mb_xl, a.overflow_hidden, style]}>
      <Container style={[a.align_start, a.p_md, a.gap_xs, {paddingRight: 48}]}>
        <Text numberOfLines={1} style={t.atoms.text_contrast_high}>
          {uri}
        </Text>
        <Text numberOfLines={2} style={[{color: t.palette.negative_400}]}>
          {message}
        </Text>
        {onRetry && (
          <Button
            label={l`Retry`}
            size="tiny"
            color="secondary"
            style={[a.mt_xs]}
            onPress={onRetry}>
            <ButtonIcon icon={RetryIcon} />
            <ButtonText>
              <Trans>Retry</Trans>
            </ButtonText>
          </Button>
        )}
      </Container>
      {onRemove && <ExternalEmbedRemoveBtn onRemove={onRemove} />}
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
