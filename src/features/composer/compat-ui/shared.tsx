/*
 * Composer UI shared by the native and web shells. Everything here reads the
 * thread store and the composer controller from context; the shells own
 * layout, scrolling, keyboard handling, and focus.
 */
import {useRef} from 'react'
import {
  ActivityIndicator,
  ScrollView,
  type StyleProp,
  StyleSheet,
  View,
  type ViewStyle,
} from 'react-native'
import {Circle as ProgressCircle} from 'react-native-progress'
import Animated, {
  type AnimatedStyle,
  FadeIn,
  FadeOut,
  LayoutAnimationConfig,
  ZoomIn,
  ZoomOut,
} from 'react-native-reanimated'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {MAX_GRAPHEME_LENGTH} from '#/lib/constants'
import {mergeRefs} from '#/lib/merge-refs'
import {type SelfLabel} from '#/lib/moderation'
import {useProfileQuery} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {videoProgressForPhase} from '#/view/com/composer/state/videoProgress'
import {UserAvatar} from '#/view/com/util/UserAvatar'
import {atoms as a, native, useAlf, useBreakpoints, useTheme} from '#/alf'
import {useNativeFontScale} from '#/alf/util/dimensions'
import {Admonition} from '#/components/Admonition'
import {Button, ButtonIcon, ButtonText} from '#/components/Button'
import * as EmojiPicker from '#/components/EmojiPicker'
import {ArrowRotateClockwise_Stroke2_Corner0_Rounded as RetryIcon} from '#/components/icons/ArrowRotate'
import {CircleInfo_Stroke2_Corner0_Rounded as CircleInfoIcon} from '#/components/icons/CircleInfo'
import {EmojiArc_Stroke2_Corner0_Rounded as EmojiSmileIcon} from '#/components/icons/Emoji'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as XIcon} from '#/components/icons/Times'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {Text} from '#/components/Typography'
import {IS_LIQUID_GLASS, IS_NATIVE, IS_WEB} from '#/env'
import {CharProgress} from '#/features/composer/compat-ui/char-progress/CharProgress'
import {DraftsButton} from '#/features/composer/compat-ui/drafts/DraftsButton'
import {
  ExternalEmbedGif,
  ExternalEmbedLink,
  FailedEmbed,
  PendingEmbed,
  RecordEmbed,
} from '#/features/composer/compat-ui/ExternalEmbed'
import {GifAltTextDialog} from '#/features/composer/compat-ui/GifAltText'
import {LabelsBtn} from '#/features/composer/compat-ui/labels/LabelsBtn'
import {Gallery} from '#/features/composer/compat-ui/photos/Gallery'
import {OpenCameraBtn} from '#/features/composer/compat-ui/photos/OpenCameraBtn'
import {SelectGifBtn} from '#/features/composer/compat-ui/photos/SelectGifBtn'
import {PostLanguageSelect} from '#/features/composer/compat-ui/select-language/PostLanguageSelect'
import {SuggestedLanguage} from '#/features/composer/compat-ui/select-language/SuggestedLanguage'
import {
  SelectMediaButton,
  type SelectMediaButtonProps,
} from '#/features/composer/compat-ui/SelectMediaButton'
import {
  getFailedMedia,
  isLinkInMediaSlot,
  isPostEmpty,
  useComposer,
} from '#/features/composer/compat-ui/session'
// TODO: Prevent naming components that coincide with RN primitives
// due to linting false positives
import {
  POST_TEXT_INPUT_PADDING_TOP,
  PostTextInput,
  type PostTextInputRef,
  postTextInputTypography,
} from '#/features/composer/compat-ui/text-input/PostTextInput'
import {ThreadgateBtn} from '#/features/composer/compat-ui/threadgate/ThreadgateBtn'
import {TopicButton} from '#/features/composer/compat-ui/topics/TopicButton'
import {SubtitleDialogBtn} from '#/features/composer/compat-ui/videos/SubtitleDialog'
import {VideoPreview} from '#/features/composer/compat-ui/videos/VideoPreview'
import {VideoTranscodeProgress} from '#/features/composer/compat-ui/videos/VideoTranscodeProgress'
import {useThreadPost, useThreadStore} from '#/features/composer/hooks'
import {
  getLinkFailureMessage,
  getUploadFailureMessage,
} from '#/features/composer/messages'
import {MAX_IMAGES_PER_POST} from '#/features/composer/store/media'
import {
  type AddMediaInput,
  type PostMediaVideo,
} from '#/features/composer/store/types'

type BarStyle = StyleProp<AnimatedStyle<ViewStyle>>

export function ComposerTopBar({
  style,
  children,
}: {
  /** The shell's scroll-dependent border. */
  style?: BarStyle
  children?: React.ReactNode
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const c = useComposer()
  const isReply = !!c.replyTo
  const isThread = c.postIds.length > 1

  const rowPadding = IS_LIQUID_GLASS ? [a.px_lg, a.pt_lg, a.pb_md] : [a.p_sm]

  return (
    <Animated.View style={style}>
      <View style={[a.relative]}>
        <View style={[a.flex_row, a.align_center, a.gap_xs, rowPadding]}>
          <Button
            label={l`Cancel`}
            variant="ghost"
            color="primary"
            shape="default"
            size="small"
            style={[{paddingLeft: 7, paddingRight: 7}]}
            hoverStyle={[a.bg_transparent, {opacity: 0.5}]}
            onPress={c.onPressCancel}
            disabled={c.isSavingDraft}
            accessibilityHint={l`Closes post composer and discards post draft`}>
            <ButtonText style={[a.text_md]} maxFontSizeMultiplier={2}>
              <Trans>Cancel</Trans>
            </ButtonText>
          </Button>
          <View style={a.flex_1} />
          {c.isPublishing || c.publishQueued ? (
            <>
              <Text style={[t.atoms.text_contrast_medium]}>
                {c.publishingStage}
              </Text>
              <View style={styles.postBtn}>
                <ActivityIndicator />
              </View>
            </>
          ) : (
            <>
              {!isReply && (
                <DraftsButton
                  onSelectDraft={draft => void c.selectDraft(draft)}
                  onSaveDraft={c.saveCurrentDraft}
                  onDiscard={() => c.clearComposer({openDraftsList: true})}
                  openListOnMount={c.openDraftsList}
                  onListOpenedOnMount={c.consumeOpenDraftsList}
                  isEmpty={c.isEmpty}
                  isDirty={c.state.isDirty}
                  draftId={c.state.draftId}
                  isSaving={c.isSavingDraft}
                  canSaveDraft={c.allPostsWithinDraftLimit}
                  textLength={c.state.posts[c.postIds[0]].text.length}
                />
              )}
              <Button
                testID="composerPublishBtn"
                label={
                  isReply
                    ? isThread
                      ? l({
                          message: 'Publish replies',
                          comment:
                            'Accessibility label for button to publish multiple replies in a thread',
                        })
                      : l({
                          message: 'Publish reply',
                          comment:
                            'Accessibility label for button to publish a single reply',
                        })
                    : isThread
                      ? l({
                          message: 'Publish posts',
                          comment:
                            'Accessibility label for button to publish multiple posts in a thread',
                        })
                      : l({
                          message: 'Publish post',
                          comment:
                            'Accessibility label for button to publish a single post',
                        })
                }
                color="primary"
                size="small"
                onPress={() => void c.publish()}
                disabled={!c.canPost || c.publishQueued || c.isSavingDraft}>
                <ButtonText style={[a.text_md]} maxFontSizeMultiplier={2}>
                  {isReply ? (
                    <Trans context="action">Reply</Trans>
                  ) : isThread ? (
                    <Trans context="action">Post All</Trans>
                  ) : (
                    <Trans context="action">Post</Trans>
                  )}
                </ButtonText>
              </Button>
            </>
          )}
        </View>
        <View
          style={[
            a.absolute,
            a.inset_0,
            a.flex_row,
            a.align_center,
            a.justify_center,
            rowPadding,
            {pointerEvents: 'none'},
          ]}>
          <NewTag />
        </View>
      </View>
      {children}
    </Animated.View>
  )
}

/**
 * Marks the composer as the new composer engine. Copy of `BetaTag`; only team
 * members see it, so the text is not translated.
 */
function NewTag() {
  const t = useTheme()
  return (
    <Text
      style={[
        a.rounded_full,
        a.px_sm,
        a.text_xs,
        a.font_semi_bold,
        {
          backgroundColor: t.palette.primary_100,
          color: t.palette.primary_600,
          paddingTop: 3,
          paddingBottom: 3,
        },
      ]}>
      New
    </Text>
  )
}

export function AltTextReminder() {
  const {missingAltError} = useComposer()
  if (!missingAltError) return null
  return (
    <Admonition type="error" style={[a.mt_2xs, a.mb_sm, a.mx_lg]}>
      {missingAltError}
    </Admonition>
  )
}

/**
 * The composer's own error, or else failed uploads: one by its message, or
 * several as a count that retries all of them at once. Link failures show on
 * their attachment instead.
 */
export function ErrorBanner() {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const c = useComposer()
  const failures = c.error ? [] : getFailedMedia(c.state)
  const isMultiple = failures.length > 1
  const failed = failures.length === 1 ? failures[0] : undefined

  let error = c.error
  let retryable = false
  if (isMultiple) {
    error = plural(failures.length, {
      one: '# upload failed.',
      other: '# uploads failed.',
    })
    retryable = failures.some(({item}) =>
      item.upload.state === 'failed' ? item.upload.retryable : true,
    )
  } else if (failed) {
    const upload = failed.item.upload
    if (upload.state === 'failed') {
      error = getUploadFailureMessage({failure: upload, i18n})
      retryable = upload.retryable
    } else {
      error = getUploadFailureMessage({failure: {code: 'caption-failed'}, i18n})
      retryable = true
    }
  }

  const onClearError = () => {
    if (c.error) {
      c.setError('')
      return
    }
    for (const {postId, item} of failures) {
      c.store.actions.removeMediaItem(postId, item.id)
    }
  }

  const onRetry = () => {
    if (isMultiple) {
      c.store.actions.retryAllFailedUploads()
    } else if (failed) {
      c.store.actions.retryMediaUpload(failed.postId, failed.item.id)
    }
  }

  if (!error) return null

  return (
    <Animated.View
      style={[a.px_lg, a.pb_sm]}
      entering={FadeIn}
      exiting={FadeOut}>
      <View
        style={[
          a.px_md,
          a.py_sm,
          a.gap_xs,
          a.rounded_sm,
          t.atoms.bg_contrast_25,
        ]}>
        <View style={[a.relative, a.flex_row, a.gap_sm, {paddingRight: 48}]}>
          <CircleInfoIcon fill={t.palette.negative_400} />
          <Text style={[a.flex_1, a.leading_snug, {paddingTop: 1}]}>
            {error}
          </Text>
          <Button
            label={
              isMultiple
                ? l`Remove failed attachments`
                : failed
                  ? l`Remove attachment`
                  : l`Dismiss error`
            }
            size="tiny"
            color="secondary"
            variant="ghost"
            shape="round"
            style={[a.absolute, {top: 0, right: 0}]}
            onPress={onClearError}>
            <ButtonIcon icon={XIcon} />
          </Button>
        </View>
        {failures.length > 0 && retryable && (
          <View style={[a.flex_row, {paddingLeft: 28}]}>
            <Button
              label={isMultiple ? l`Retry all uploads` : l`Retry upload`}
              size="tiny"
              color="secondary"
              onPress={onRetry}>
              <ButtonIcon icon={RetryIcon} />
              <ButtonText>
                {isMultiple ? <Trans>Retry all</Trans> : <Trans>Retry</Trans>}
              </ButtonText>
            </Button>
          </View>
        )}
      </View>
    </Animated.View>
  )
}

export function ComposerPost({postId, index}: {postId: string; index: number}) {
  const c = useComposer()
  const store = useThreadStore()
  const post = useThreadPost(postId)
  const {currentAccount} = useSession()
  const currentDid = currentAccount!.did
  const inputRef = useRef<PostTextInputRef>(null)
  const {t: l} = useLingui()
  const {data: currentProfile} = useProfileQuery({did: currentDid})
  const discardPromptControl = Prompt.usePromptControl()
  const {fonts} = useAlf()
  const nativeFontScale = useNativeFontScale()

  if (!post) return null

  const isActive = postId === c.activePostId
  const isFirstPost = index === 0
  const isLastPost = index === c.postIds.length - 1
  const isPartOfThread = c.postIds.length > 1
  const isReply = index > 0 || !!c.replyTo
  const canRemovePost = c.postIds.length > 1
  const topicDisabled = c.isPublishing || c.publishQueued || c.isSavingDraft
  const isTextOnly = !post.attachments.record && !post.attachments.media
  const forceMinHeight = IS_WEB && isTextOnly && isActive
  const placeholder = isReply
    ? isFirstPost
      ? l`Write your reply`
      : l`Add another post`
    : l`What's up?`

  /* With the topic above it, center the avatar on the input's first line. */
  const showTopicRow = c.topicsEnabled && !isReply
  const avatarSize = 42
  const lineHeight = Math.round(
    postTextInputTypography.fontSize *
      fonts.scaleMultiplier *
      postTextInputTypography.lineHeight,
  )
  const firstLineHeight = IS_NATIVE ? lineHeight * nativeFontScale : lineHeight
  const avatarTop =
    POST_TEXT_INPUT_PADDING_TOP + (firstLineHeight - avatarSize) / 2

  return (
    <View
      // Keep focused inputs attached while active-state opacity changes.
      collapsable={false}
      style={[
        a.mx_lg,
        a.mb_sm,
        !isActive && isLastPost && a.mb_lg,
        !isActive && styles.inactivePost,
        isTextOnly && isLastPost && IS_NATIVE && a.flex_grow,
      ]}>
      {showTopicRow && (
        <View
          style={[
            a.pl_md,
            isPartOfThread && a.pr_4xl,
            {marginLeft: avatarSize},
          ]}>
          <TopicButton
            did={currentDid}
            value={post.topic}
            disabled={topicDisabled}
            onSelect={value => {
              store.actions.setPostTopic(postId, value)
              inputRef.current?.focus()
            }}
          />
        </View>
      )}
      <View style={[a.flex_row, IS_NATIVE && a.flex_1]}>
        <UserAvatar
          avatar={currentProfile?.avatar}
          size={avatarSize}
          type={currentProfile?.associated?.labeler ? 'labeler' : 'user'}
          style={showTopicRow ? {marginTop: avatarTop} : a.mt_xs}
        />
        <PostTextInput
          ref={mergeRefs([inputRef, isActive ? c.textInputRef : null])}
          initialText={post.text}
          placeholder={placeholder}
          autoFocus={isActive}
          forceMinHeight={forceMinHeight}
          // To avoid overlap with the close button:
          hasRightPadding={isPartOfThread}
          isActive={isActive}
          onChange={text => store.actions.setPostText(postId, text)}
          onFocus={() => c.setActivePostId(postId)}
          onPhotoPasted={uri => c.onPhotoPasted(postId, uri)}
          onNewLink={uri => store.actions.addLink(postId, uri)}
          onError={c.setError}
          onPressPublish={() => void c.publish()}
          accessibilityLabel={l`Write post`}
          accessibilityHint={l`Compose posts up to ${plural(
            MAX_GRAPHEME_LENGTH || 0,
            {
              other: '# characters',
            },
          )} in length`}
        />
      </View>

      {canRemovePost && isActive && (
        <>
          <Button
            label={l`Delete post`}
            size="small"
            color="secondary"
            variant="ghost"
            shape="round"
            style={[a.absolute, {top: 0, right: 0}]}
            onPress={() => {
              if ((c.topicsEnabled && post.topic) || !isPostEmpty(post)) {
                discardPromptControl.open()
              } else {
                c.removePost(postId)
              }
            }}>
            <ButtonIcon icon={XIcon} />
          </Button>
          <Prompt.Basic
            control={discardPromptControl}
            title={l`Discard post?`}
            description={l`Are you sure you'd like to discard this post?`}
            onConfirm={() => c.removePost(postId)}
            confirmButtonCta={l`Discard`}
            confirmButtonColor="negative"
          />
        </>
      )}

      <ComposerEmbeds postId={postId} index={index} isActivePost={isActive} />
    </View>
  )
}

function ComposerEmbeds({
  postId,
  index,
  isActivePost,
}: {
  postId: string
  index: number
  isActivePost: boolean
}) {
  const c = useComposer()
  const store = useThreadStore()
  const post = useThreadPost(postId)
  const {i18n} = useLingui()
  if (!post) return null

  const {record, media} = post.attachments
  const removeMedia = () => store.actions.removeMediaAttachment(postId)
  const video =
    media?.state === 'resolved' && media.kind === 'video' ? media.item : null
  /* An explicit quote from the intent can't be removed once it resolved. */
  const canRemoveRecord =
    index > 0 || !c.hasInitialRecord || record?.state === 'failed'

  return (
    <>
      {media?.state === 'resolved' && media.kind === 'images' && (
        <Gallery postId={postId} images={media.items} />
      )}

      {media?.state === 'resolved' && media.kind === 'gif' && (
        <View style={[a.relative, a.mt_lg]} key={media.item.gif.url}>
          <ExternalEmbedGif gif={media.item.gif} onRemove={removeMedia} />
          <GifAltTextDialog
            gif={media.item.gif}
            altText={media.item.altText}
            onSubmit={altText =>
              store.actions.setMediaAltText(postId, media.item.id, altText)
            }
          />
        </View>
      )}

      {media?.state === 'resolved' &&
        (media.kind === 'external' || media.kind === 'chat-invite') && (
          <View style={[a.relative, a.mt_lg]} key={media.uri}>
            <ExternalEmbedLink card={media} onRemove={removeMedia} />
          </View>
        )}

      {media?.state === 'pending' && (
        <View style={[a.relative, a.mt_lg]} key={media.uri}>
          <PendingEmbed onRemove={removeMedia} />
        </View>
      )}

      {media?.state === 'failed' && (
        <View style={[a.relative, a.mt_lg]} key={media.uri}>
          <FailedEmbed
            uri={media.uri}
            message={getLinkFailureMessage({code: media.code, i18n})}
            onRetry={
              media.retryable
                ? () => store.actions.retryAttachment(postId, 'media')
                : undefined
            }
            onRemove={removeMedia}
          />
        </View>
      )}

      {post.pendingLinkUri && (
        <View style={[a.relative, a.mt_lg]}>
          <PendingEmbed />
        </View>
      )}

      <LayoutAnimationConfig skipExiting>
        {video && (
          <Animated.View
            style={[a.w_full, a.mt_lg]}
            entering={native(ZoomIn)}
            exiting={native(ZoomOut)}>
            {isCompressing(video) ? (
              <VideoTranscodeProgress
                video={video}
                progress={
                  video.upload.state === 'uploading'
                    ? (video.upload.progress ?? 0)
                    : 0
                }
                clear={removeMedia}
              />
            ) : (
              <VideoPreview
                video={video}
                isActivePost={isActivePost}
                clear={removeMedia}
              />
            )}
            <SubtitleDialogBtn
              defaultAltText={video.altText}
              saveAltText={altText =>
                store.actions.setMediaAltText(postId, video.id, altText)
              }
              captions={video.captions}
              saveCaptions={captions => {
                store.actions.setVideoCaptions(postId, video.id, captions)
              }}
            />
          </Animated.View>
        )}
      </LayoutAnimationConfig>

      {record && (
        <View
          style={[a.pb_sm, video ? [a.pt_md] : [a.pt_xl], IS_WEB && [a.pb_md]]}>
          {record.state === 'resolved' ? (
            <RecordEmbed
              record={record}
              onRemove={
                canRemoveRecord
                  ? () => store.actions.removeRecordAttachment(postId)
                  : undefined
              }
            />
          ) : record.state === 'pending' ? (
            <PendingEmbed
              style={a.mb_0}
              onRemove={
                canRemoveRecord
                  ? () => store.actions.removeRecordAttachment(postId)
                  : undefined
              }
            />
          ) : (
            <FailedEmbed
              style={a.mb_0}
              uri={record.uri}
              message={getLinkFailureMessage({code: record.code, i18n})}
              onRetry={
                record.retryable
                  ? () => store.actions.retryAttachment(postId, 'record')
                  : undefined
              }
              onRemove={() => store.actions.removeRecordAttachment(postId)}
            />
          )}
        </View>
      )}
    </>
  )
}

/** Before the video has a preview, as the legacy composer showed it. */
function isCompressing(video: PostMediaVideo) {
  return (
    video.upload.state === 'pending' ||
    (video.upload.state === 'uploading' &&
      (video.upload.phase === undefined ||
        video.upload.phase === 'validating' ||
        video.upload.phase === 'compressing'))
  )
}

/** Suggested language, pills, and the toolbar: everything below the posts. */
export function ComposerFooterArea({
  bottomBarStyle,
}: {
  bottomBarStyle?: BarStyle
}) {
  const c = useComposer()
  return (
    <>
      <SuggestedLanguage
        text={c.activePost.text}
        replyToLanguages={c.replyToLanguages}
        currentLanguages={c.currentLanguages}
        onAcceptSuggestedLanguage={c.onAcceptSuggestedLanguage}
        onNudge={c.onLanguageNudge}
      />
      <ComposerPills bottomBarStyle={bottomBarStyle} />
      <ComposerFooter />
    </>
  )
}

function ComposerPills({bottomBarStyle}: {bottomBarStyle?: BarStyle}) {
  const t = useTheme()
  const c = useComposer()
  const store = useThreadStore()
  const post = c.activePost
  const isReply = !!c.replyTo
  const media = post.attachments.media
  const hasMedia =
    media?.state === 'resolved' &&
    (media.kind === 'images' || media.kind === 'gif' || media.kind === 'video')
  const hasLink =
    media?.state === 'resolved' &&
    (media.kind === 'external' || media.kind === 'chat-invite')

  // Don't render anything if no pills are going to be displayed
  if (isReply && !hasMedia && !hasLink) {
    return null
  }

  return (
    <Animated.View style={[a.flex_row, a.p_sm, t.atoms.bg, bottomBarStyle]}>
      <ScrollView
        contentContainerStyle={[a.gap_sm]}
        horizontal={true}
        bounces={false}
        keyboardShouldPersistTaps="always"
        showsHorizontalScrollIndicator={false}>
        {isReply ? null : (
          <ThreadgateBtn
            threadgateAllowRules={c.state.threadgateAllowRules}
            onChangeThreadgateAllowRules={rules =>
              store.actions.setThreadgateAllowRules(rules)
            }
            postgateEmbeddingRules={c.state.postgateEmbeddingRules}
            onChangePostgateEmbeddingRules={rules =>
              store.actions.setPostgateEmbeddingRules(rules)
            }
            style={bottomBarStyle}
          />
        )}
        {hasMedia || hasLink ? (
          <LabelsBtn
            labels={post.labels as SelfLabel[]}
            onChange={labels =>
              store.actions.setPostLabels(c.activePostId, labels)
            }
          />
        ) : null}
      </ScrollView>
    </Animated.View>
  )
}

function ComposerFooter() {
  const t = useTheme()
  const {t: l} = useLingui()
  const {gtPhone} = useBreakpoints()
  const c = useComposer()
  const post = c.activePost
  const postId = c.activePostId

  /* A link card gives way to media, so it doesn't block selection. */
  const linkInSlot = isLinkInMediaSlot(post)
  const media = linkInSlot ? undefined : post.attachments.media
  const images =
    media?.state === 'resolved' && media.kind === 'images' ? media.items : []
  const video =
    media?.state === 'resolved' && media.kind === 'video' ? media.item : null
  const imagesRemaining = linkInSlot
    ? MAX_IMAGES_PER_POST
    : post.imageSelectionsRemaining
  const videosRemaining = linkInSlot ? 1 : post.videoSelectionsRemaining
  const gifsRemaining = linkInSlot ? 1 : post.gifSelectionsRemaining

  const onSelectAssets: SelectMediaButtonProps['onSelectAssets'] = ({
    type,
    assets,
    errors,
  }) => {
    for (const error of errors) {
      Toast.show(error, {type: 'warning'})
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
      /* Animated GIF files use the video pipeline. */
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
    c.addMedia(postId, inputs)
  }

  return (
    <View
      style={[
        a.flex_row,
        a.py_xs,
        {paddingLeft: 7, paddingRight: 16},
        a.align_center,
        a.border_t,
        t.atoms.bg,
        t.atoms.border_contrast_medium,
        a.justify_between,
      ]}>
      <View style={[a.flex_row, a.align_center]}>
        <LayoutAnimationConfig skipEntering skipExiting>
          {video && video.upload.state !== 'uploaded' ? (
            <VideoUploadToolbar video={video} />
          ) : (
            <ToolbarWrapper style={[a.flex_row, a.align_center, a.gap_xs]}>
              <SelectMediaButton
                disabled={imagesRemaining === 0 && videosRemaining === 0}
                allowedAssetTypes={images.length > 0 ? 'image' : undefined}
                selectedAssetsCount={images.length || (video ? 1 : 0)}
                onSelectAssets={onSelectAssets}
                autoOpen={c.openGallery}
                onAutoOpen={c.consumeOpenGallery}
              />
              <OpenCameraBtn
                disabled={imagesRemaining === 0}
                onAdd={inputs => c.addMedia(postId, inputs)}
              />
              <SelectGifBtn
                onSelectGif={gif => c.addMedia(postId, [{kind: 'gif', gif}])}
                disabled={gifsRemaining === 0}
              />
              {IS_WEB && gtPhone ? (
                <EmojiPicker.Root
                  nextFocusRef={c.textInputRef}
                  onEmojiSelect={emoji =>
                    c.textInputRef.current?.insert(emoji.native)
                  }>
                  <EmojiPicker.Trigger label={l`Open emoji picker`}>
                    {({props}) => (
                      <Button
                        style={a.p_sm}
                        label={props.accessibilityLabel}
                        variant="ghost"
                        shape="round"
                        color="primary"
                        {...props}>
                        <EmojiSmileIcon size="lg" />
                      </Button>
                    )}
                  </EmojiPicker.Trigger>
                  <EmojiPicker.Picker />
                </EmojiPicker.Root>
              ) : null}
            </ToolbarWrapper>
          )}
        </LayoutAnimationConfig>
      </View>
      <View style={[a.flex_row, a.align_center, a.justify_between]}>
        {c.showAddButton && (
          <Button
            label={l`Add another post to thread`}
            onPress={c.addPost}
            style={[a.p_sm]}
            variant="ghost"
            shape="round"
            color="primary">
            <PlusIcon size="lg" />
          </Button>
        )}
        <PostLanguageSelect
          currentLanguages={c.currentLanguages}
          onSelectLanguage={c.onSelectLanguage}
          nudgeAt={c.languageNudgeAt}
        />
        <CharProgress
          count={c.lengths[c.activePostIndex].shortenedGraphemeLength}
          style={{width: 65}}
        />
      </View>
    </View>
  )
}

function ToolbarWrapper({
  style,
  children,
}: {
  style: StyleProp<ViewStyle>
  children: React.ReactNode
}) {
  if (IS_WEB) return children
  return (
    <Animated.View
      style={style}
      entering={FadeIn.duration(400)}
      exiting={FadeOut.duration(400)}>
      {children}
    </Animated.View>
  )
}

function VideoUploadToolbar({video}: {video: PostMediaVideo}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const isGif = video.mimeType === 'image/gif'
  const upload = video.upload

  let text = ''
  let progress = 0
  if (upload.state === 'failed') {
    text = l`Error`
    progress = 1
  } else if (upload.state === 'uploading' && upload.phase === 'processing') {
    text = isGif ? l`Processing GIF...` : l`Processing video...`
    progress = videoProgressForPhase('processing', upload.progress ?? 0)
  } else if (upload.state === 'uploading' && upload.phase === 'uploading') {
    text = isGif ? l`Uploading GIF...` : l`Uploading video...`
    progress = videoProgressForPhase('uploading', upload.progress ?? 0)
  } else {
    text = isGif ? l`Compressing GIF...` : l`Compressing video...`
    progress = videoProgressForPhase(
      'compressing',
      upload.state === 'uploading' ? (upload.progress ?? 0) : 0,
    )
  }

  return (
    <ToolbarWrapper style={[a.flex_row, a.align_center, {paddingVertical: 5}]}>
      <Animated.View entering={ZoomIn.duration(300)}>
        <ProgressCircle
          size={30}
          borderWidth={1}
          borderColor={t.atoms.border_contrast_low.borderColor}
          color={
            upload.state === 'failed'
              ? t.palette.negative_500
              : t.palette.primary_500
          }
          progress={progress}
        />
      </Animated.View>
      <Text style={[a.font_semi_bold, a.ml_sm]}>{text}</Text>
    </ToolbarWrapper>
  )
}

/** The discard and skip-empty-posts prompts. */
export function ComposerPrompts() {
  const {t: l} = useLingui()
  const c = useComposer()

  return (
    <>
      {c.replyTo ? (
        <Prompt.Basic
          control={c.discardPromptControl}
          title={l`Discard draft?`}
          description=""
          confirmButtonCta={l`Discard`}
          confirmButtonColor="negative"
          onConfirm={c.onDiscard}
        />
      ) : (
        <Prompt.Outer control={c.discardPromptControl}>
          <Prompt.Content>
            <Prompt.TitleText>
              {c.allPostsWithinDraftLimit ? (
                c.state.draftId ? (
                  <Trans>Save changes?</Trans>
                ) : (
                  <Trans>Save draft?</Trans>
                )
              ) : (
                <Trans>Discard post?</Trans>
              )}
            </Prompt.TitleText>
            <Prompt.DescriptionText>
              {c.allPostsWithinDraftLimit ? (
                c.state.draftId ? (
                  <Trans>
                    You have unsaved changes to this draft, would you like to
                    save them?
                  </Trans>
                ) : (
                  <Trans>
                    Would you like to save this as a draft to edit later?
                  </Trans>
                )
              ) : (
                <Trans>You can only save drafts up to 1000 characters.</Trans>
              )}
            </Prompt.DescriptionText>
          </Prompt.Content>
          <Prompt.Actions>
            {c.allPostsWithinDraftLimit && (
              <Prompt.Action
                cta={c.state.draftId ? l`Save changes` : l`Save draft`}
                onPress={() => void c.saveDraftAndClose()}
                color="primary"
              />
            )}
            <Prompt.Cancel cta={l`Keep editing`} />
            <Prompt.Action
              cta={l`Discard`}
              onPress={c.onDiscard}
              color="negative_subtle"
            />
          </Prompt.Actions>
        </Prompt.Outer>
      )}

      <Prompt.Basic
        control={c.emptyPostsPromptControl}
        title={l`Skip empty posts?`}
        description={l`Your thread has empty posts that will be skipped. The remaining posts will be published as a thread.`}
        confirmButtonCta={l`Post anyway`}
        cancelButtonCta={l`Keep editing`}
        onConfirm={() => void c.publish({skipEmptyPostsConfirmed: true})}
      />
    </>
  )
}

const styles = StyleSheet.create({
  postBtn: {
    borderRadius: 20,
    paddingHorizontal: 20,
    paddingVertical: 6,
    marginLeft: 12,
  },
  inactivePost: {
    opacity: 0.5,
  },
})
