import {useState} from 'react'
import {View} from 'react-native'

import {MAX_GRAPHEME_LENGTH} from '#/lib/constants'
import {type SelfLabel} from '#/lib/moderation'
import {LabelsBtn} from '#/view/com/composer/labels/LabelsBtn'
import {
  SelectMediaButton,
  type SelectMediaButtonProps,
} from '#/view/com/composer/SelectMediaButton'
import {
  MediaAttachmentView,
  PendingLinkView,
  RecordAttachmentView,
} from '#/screens/DebugComposer/components/AttachmentControls'
import {AttachUrlDialogButton} from '#/screens/DebugComposer/components/RecordAttachControls'
import {StatusBadgeText} from '#/screens/DebugComposer/components/StatusBadge'
import {parseTagsInput} from '#/screens/DebugComposer/parseTagsInput'
import {type PlanSummary} from '#/screens/DebugComposer/summarizeThreadPlan'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Composer} from '#/components/Composer'
import * as Dialog from '#/components/Dialog'
import {LanguageSelectDialog} from '#/components/dialogs/LanguageSelectDialog'
import * as TextField from '#/components/forms/TextField'
import * as toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {
  useThreadPost,
  useThreadPostRichText,
  useThreadStore,
} from '#/features/composer/hooks'
import {type AddMediaInput} from '#/features/composer/store/types'
import {GifPickerDialog} from '#/features/gifPicker/GifPickerDialog'

/**
 * Editor for one thread post: text with facet detection, reorder/removal,
 * languages, labels, explicit tags, media/GIF/URL attachments, and per-item
 * upload state. All edits go straight to store actions; the text input is
 * uncontrolled and owned by React, mirrored into the store on change.
 */
export function PostCard({
  postId,
  index,
  isLast,
  planError,
}: {
  postId: string
  index: number
  isLast: boolean
  planError?: Extract<PlanSummary, {ok: false}>['error']
}) {
  const post = useThreadPost(postId)
  const store = useThreadStore()
  const t = useTheme()

  /*
   * The Composer input is uncontrolled: defaultValue is read once on mount
   * (sessions remount this card via the session key) and every change is
   * mirrored back into the store.
   */
  const [initialText] = useState(() => post?.text ?? '')

  if (!post) return null

  return (
    <View
      style={[
        a.p_sm,
        a.rounded_md,
        a.border,
        t.atoms.border_contrast_low,
        planError && {borderColor: t.palette.negative_500},
        t.atoms.bg_contrast_25,
        a.gap_sm,
      ]}
      testID={`debugComposer-post-${postId}`}>
      <View style={[a.flex_row, a.align_center, a.flex_wrap, a.gap_xs]}>
        <Text style={[a.font_bold]}>Post {index + 1}</Text>
        <Text
          selectable
          numberOfLines={1}
          style={[
            a.flex_1,
            a.text_xs,
            t.atoms.text_contrast_medium,
            {fontFamily: 'monospace', minWidth: 80},
          ]}>
          {postId}
        </Text>
        <View style={[a.flex_row, a.gap_xs]}>
          <Button
            disabled={index === 0}
            label={`Move post ${index + 1} up`}
            testID={`debugComposer-post-${postId}-move-up`}
            size="tiny"
            color="secondary"
            onPress={() => store.actions.movePost(postId, index - 1)}>
            <ButtonText>Up</ButtonText>
          </Button>
          <Button
            disabled={isLast}
            label={`Move post ${index + 1} down`}
            testID={`debugComposer-post-${postId}-move-down`}
            size="tiny"
            color="secondary"
            onPress={() => store.actions.movePost(postId, index + 1)}>
            <ButtonText>Down</ButtonText>
          </Button>
          <Button
            label={`Remove post ${index + 1}`}
            testID={`debugComposer-post-${postId}-remove`}
            size="tiny"
            color="negative_subtle"
            onPress={() => store.actions.removePost(postId)}>
            <ButtonText>Remove</ButtonText>
          </Button>
        </View>
      </View>

      {planError && (
        <View style={[a.self_start]}>
          <StatusBadgeText tone="negative">{`plan error · ${planError.code}`}</StatusBadgeText>
        </View>
      )}

      <Composer
        label={`Post ${index + 1} text`}
        placeholder="Write here. Pasting a URL attaches it when committed."
        defaultValue={initialText}
        testID={`debugComposer-post-${postId}-text`}
        onChange={text => store.actions.setPostText(postId, text)}
        onFacetCommitted={facet => {
          if (facet.type === 'url') {
            store.actions.addLink(postId, facet.value)
          }
        }}
      />

      <PostMetaRow postId={postId} index={index} />
      <PendingLinkView postId={postId} />
      <RecordAttachmentView postId={postId} />
      <MediaAttachmentView
        postId={postId}
        planErrorMediaId={
          planError?.code === 'missing-alt-text' ? planError.mediaId : undefined
        }
      />
    </View>
  )
}

/** Grapheme feedback plus the per-post editing controls. */
function PostMetaRow({postId, index}: {postId: string; index: number}) {
  const t = useTheme()
  const store = useThreadStore()
  const post = useThreadPost(postId)
  const {shortenedGraphemeLength} = useThreadPostRichText(postId)
  const languageControl = Dialog.useDialogControl()
  const gifControl = Dialog.useDialogControl()

  if (!post) return null

  const onSelectAssets: SelectMediaButtonProps['onSelectAssets'] = ({
    type,
    assets,
    errors,
  }) => {
    for (const error of errors) {
      toast.show(error, {type: 'warning'})
    }
    if (assets.length === 0) return
    let inputs: AddMediaInput[]
    if (type === 'image') {
      inputs = assets.map(asset => ({
        kind: 'image',
        uri: asset.uri,
        width: asset.width,
        height: asset.height,
        mimeType: asset.mimeType ?? undefined,
        fileSize: asset.fileSize,
      }))
    } else {
      /* Animated GIF files use the video pipeline, like production. */
      const asset = assets[0]
      inputs = [
        {
          kind: 'video',
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
          mimeType: asset.mimeType ?? undefined,
          duration: asset.duration ?? undefined,
          fileSize: asset.fileSize,
          file: asset.file ?? undefined,
        },
      ]
    }
    store.actions.addMedia(postId, inputs)
  }

  const media = post.attachments.media
  const imageCount =
    media?.state === 'resolved' && media.kind === 'images'
      ? media.items.length
      : 0
  const mediaSelectionDisabled =
    post.imageSelectionsRemaining === 0 && post.videoSelectionsRemaining === 0
  const gifSelectionDisabled = post.gifSelectionsRemaining === 0

  return (
    <View style={[a.gap_sm]}>
      <View style={[a.flex_row, a.align_center, a.gap_sm, a.flex_wrap]}>
        <Text
          style={[
            a.text_xs,
            t.atoms.text_contrast_medium,
            {fontFamily: 'monospace'},
            shortenedGraphemeLength > MAX_GRAPHEME_LENGTH && {
              color: t.palette.negative_500,
            },
          ]}>
          chars {shortenedGraphemeLength}/{MAX_GRAPHEME_LENGTH}
        </Text>
        <Text
          style={[
            a.text_xs,
            t.atoms.text_contrast_medium,
            {fontFamily: 'monospace'},
          ]}>
          langs {post.langs.length ? post.langs.join(', ') : 'none'} · labels{' '}
          {post.labels.length ? post.labels.join(', ') : 'none'} · capacity img{' '}
          {post.imageSelectionsRemaining} vid {post.videoSelectionsRemaining}{' '}
          gif {post.gifSelectionsRemaining}
        </Text>
      </View>

      <View style={[a.flex_row, a.align_center, a.flex_wrap, a.gap_xs]}>
        <SelectMediaButton
          testID={`debugComposer-post-${postId}-media-picker`}
          disabled={mediaSelectionDisabled}
          allowedAssetTypes={imageCount > 0 ? 'image' : undefined}
          selectedAssetsCount={imageCount}
          onSelectAssets={onSelectAssets}
        />
        <Button
          label={`Select a GIF for post ${index + 1}`}
          accessibilityHint="Opens the GIF picker dialog"
          testID={`debugComposer-post-${postId}-gif`}
          size="tiny"
          color="secondary"
          disabled={gifSelectionDisabled}
          onPress={gifControl.open}>
          <ButtonText>GIF</ButtonText>
        </Button>
        <Button
          label={`Choose languages for post ${index + 1}`}
          accessibilityHint="Opens the language selection dialog"
          testID={`debugComposer-post-${postId}-langs`}
          size="tiny"
          color="secondary"
          onPress={languageControl.open}>
          <ButtonText>
            {post.langs.length > 0 ? post.langs.join(', ') : 'Langs'}
          </ButtonText>
        </Button>
        <LabelsBtn
          testID={`debugComposer-post-${postId}-labels`}
          labels={post.labels as SelfLabel[]}
          onChange={labels => store.actions.setPostLabels(postId, labels)}
        />
        <AttachUrlDialogButton postId={postId} index={index} />
      </View>

      <TagsInput postId={postId} index={index} />
      <TopicInput postId={postId} index={index} />

      <LanguageSelectDialog
        control={languageControl}
        titleText="Choose post languages"
        subtitleText="Select up to 3 languages used in this post"
        currentLanguages={post.langs}
        maxLanguages={3}
        onSelectLanguages={languages =>
          store.actions.setPostLanguages(postId, languages)
        }
      />
      <GifPickerDialog
        control={gifControl}
        onSelectGif={gif =>
          store.actions.addMedia(postId, [{kind: 'gif', gif}])
        }
      />
    </View>
  )
}

/**
 * Explicit post tags, comma separated, emitted as post tags - separate from
 * #hashtags typed in the text. Deliberately utility-grade: the string is
 * split at commas into setPostTags on every change.
 */
function TagsInput({postId, index}: {postId: string; index: number}) {
  const store = useThreadStore()
  const post = useThreadPost(postId)
  /*
   * Uncontrolled, like the post text: the initial value is read once on
   * mount and sessions remount this card via the session key.
   */
  const [initialTags] = useState(() => (post?.tags ?? []).join(', '))
  if (!post) return null
  return (
    <TextField.Root>
      <TextField.Input
        label={`Explicit tags for post ${index + 1}, comma separated`}
        testID={`debugComposer-post-${postId}-tags`}
        defaultValue={initialTags}
        onChangeText={text =>
          store.actions.setPostTags(postId, parseTagsInput({text}))
        }
        placeholder="Tags, comma separated"
        autoCapitalize="none"
        autoCorrect={false}
      />
    </TextField.Root>
  )
}

/**
 * Free-text topic display value; production picks it with a topic search. An
 * empty field clears the topic.
 */
function TopicInput({postId, index}: {postId: string; index: number}) {
  const store = useThreadStore()
  const post = useThreadPost(postId)
  /* Uncontrolled, like the tags input. */
  const [initialTopic] = useState(() => post?.topic ?? '')
  if (!post) return null
  return (
    <TextField.Root>
      <TextField.Input
        label={`Topic for post ${index + 1}`}
        testID={`debugComposer-post-${postId}-topic`}
        defaultValue={initialTopic}
        onChangeText={text =>
          store.actions.setPostTopic(postId, text.trim() || undefined)
        }
        placeholder="Topic"
        autoCorrect={false}
      />
    </TextField.Root>
  )
}
