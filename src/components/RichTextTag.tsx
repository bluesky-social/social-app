import {type StyleProp, Text as RNText, type TextStyle} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {Trans, useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useMutationState} from '@tanstack/react-query'

import {useOpenComposer} from '#/lib/hooks/useOpenComposer'
import {type NavigationProp} from '#/lib/routes/types'
import {isInvalidHandle} from '#/lib/strings/handles'
import {
  mutedWordsMutationKey,
  usePreferencesQuery,
  useRemoveMutedWordsMutation,
  useUpsertMutedWordsMutation,
} from '#/state/queries/preferences'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import {EditBig_Stroke2_Corner2_Rounded as EditBig} from '#/components/icons/EditBig'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as Search} from '#/components/icons/MagnifyingGlass'
import {Mute_Stroke2_Corner0_Rounded as Mute} from '#/components/icons/Mute'
import {Person_Stroke2_Corner0_Rounded as Person} from '#/components/icons/Person'
import {
  createStaticClick,
  createStaticClickIfUnmodified,
  InlineLinkText,
} from '#/components/Link'
import {Loader} from '#/components/Loader'
import * as Menu from '#/components/Menu'
import * as Toast from '#/components/Toast'
import {IS_NATIVE, IS_WEB} from '#/env'
import {type app} from '#/lexicons'

export function RichTextTag({
  tag,
  display,
  authorHandle,
  textStyle,
}: {
  tag: string
  display: string
  authorHandle?: string
  textStyle: StyleProp<TextStyle>
}) {
  const {t: l} = useLingui()
  const isCashtag = tag.startsWith('$')
  const label = isCashtag ? l`Cashtag ${tag}` : l`Hashtag ${tag}`
  const hint = IS_NATIVE
    ? l`Long press to open tag menu for ${isCashtag ? tag : `#${tag}`}`
    : l`Click to open tag menu for ${isCashtag ? tag : `#${tag}`}`

  return (
    <Menu.Root>
      <Menu.Trigger label={label} hint={hint}>
        {({props: menuProps}) => (
          <InlineLinkText
            to={{
              screen: 'Hashtag',
              params: {tag: encodeURIComponent(tag)},
            }}
            {...menuProps}
            onPress={e => {
              if (IS_WEB) {
                return createStaticClickIfUnmodified(() => {
                  if (!IS_NATIVE) {
                    menuProps.onPress()
                  }
                }).onPress(e)
              }
            }}
            onLongPress={createStaticClick(menuProps.onPress).onPress}
            accessibilityHint={hint}
            label={label}
            style={textStyle}
            emoji>
            {IS_NATIVE ? (
              display
            ) : (
              <RNText ref={menuProps.ref}>{display}</RNText>
            )}
          </InlineLinkText>
        )}
      </Menu.Trigger>
      <Menu.Outer>
        <RichTextTagMenuItems
          tag={tag}
          display={display}
          authorHandle={authorHandle}
        />
      </Menu.Outer>
    </Menu.Root>
  )
}

/**
 * Every hashtag in every post renders a menu, so the queries and mutations
 * live in here, under `Menu.Outer`, and only run while the menu is open.
 */
function RichTextTagMenuItems({
  tag,
  display,
  authorHandle,
}: {
  tag: string
  display: string
  authorHandle?: string
}) {
  const {t: l} = useLingui()
  const {isLoading: isPreferencesLoading, data: preferences} =
    usePreferencesQuery()
  const {mutateAsync: upsertMutedWord} = useUpsertMutedWordsMutation()
  const {mutateAsync: removeMutedWords} = useRemoveMutedWordsMutation()
  /*
   * Read pending mutes from the mutation cache rather than the observers
   * above: pressing an item closes the menu, which unmounts this component
   * before the save lands.
   */
  const pendingChange = useMutationState({
    filters: {mutationKey: mutedWordsMutationKey, status: 'pending'},
    select: mutation => ({
      mute: mutation.options.mutationKey?.[1] === 'upsert',
      words: mutation.state.variables as app.bsky.actor.defs.MutedWord[],
    }),
  }).findLast(change =>
    change.words.some(
      word => word.value === tag && word.targets.includes('tag'),
    ),
  )
  const navigation = useNavigation<NavigationProp>()
  const {openComposer} = useOpenComposer()
  const isCashtag = tag.startsWith('$')
  const postWithTagLabel = l`Post with ${display}`
  const copyTagLabel = l`Copy ${display}`

  const isMuted = pendingChange
    ? pendingChange.mute
    : Boolean(
        preferences?.moderationPrefs.mutedWords?.some(
          m => m.value === tag && m.targets.includes('tag'),
        ),
      )

  /*
   * Mute word records that exactly match the tag in question.
   */
  const removeableMuteWords =
    preferences?.moderationPrefs.mutedWords?.filter(word => {
      return word.value === tag
    }) || []

  return (
    <>
      <Menu.Group>
        <Menu.Item
          label={l`See ${isCashtag ? tag : `#${tag}`} posts`}
          onPress={() => {
            navigation.push('Hashtag', {
              tag: encodeURIComponent(tag),
            })
          }}>
          <Menu.ItemText>
            {isCashtag ? (
              <Trans>See {tag} posts</Trans>
            ) : (
              <Trans>See #{tag} posts</Trans>
            )}
          </Menu.ItemText>
          <Menu.ItemIcon icon={Search} />
        </Menu.Item>
        {authorHandle && !isInvalidHandle(authorHandle) && (
          <Menu.Item
            label={l`See ${isCashtag ? tag : `#${tag}`} posts by user`}
            onPress={() => {
              navigation.push('Hashtag', {
                tag: encodeURIComponent(tag),
                author: authorHandle,
              })
            }}>
            <Menu.ItemText>
              {isCashtag ? (
                <Trans>See {tag} posts by user</Trans>
              ) : (
                <Trans>See #{tag} posts by user</Trans>
              )}
            </Menu.ItemText>
            <Menu.ItemIcon icon={Person} />
          </Menu.Item>
        )}
      </Menu.Group>
      <Menu.Divider />
      <Menu.Group>
        <Menu.Item
          label={postWithTagLabel}
          onPress={() => {
            openComposer({
              text: `${display} `,
              logContext: 'Hashtag',
            })
          }}>
          <Menu.ItemText>{postWithTagLabel}</Menu.ItemText>
          <Menu.ItemIcon icon={EditBig} />
        </Menu.Item>
      </Menu.Group>
      <Menu.Divider />
      <Menu.Group>
        <Menu.Item
          label={copyTagLabel}
          onPress={() => {
            void Clipboard.setStringAsync(display)
            Toast.show(l`Copied to clipboard`, {
              type: 'success',
            })
          }}>
          <Menu.ItemText>{copyTagLabel}</Menu.ItemText>
          <Menu.ItemIcon icon={ClipboardIcon} />
        </Menu.Item>
      </Menu.Group>
      <Menu.Divider />
      <Menu.Item
        // a mute that's still saving has no record to remove yet
        disabled={Boolean(pendingChange)}
        label={
          isMuted
            ? l`Unmute ${isCashtag ? tag : `#${tag}`}`
            : l`Mute ${isCashtag ? tag : `#${tag}`}`
        }
        onPress={() => {
          if (isMuted) {
            removeMutedWords(removeableMuteWords)
          } else {
            upsertMutedWord([
              {value: tag, targets: ['tag'], actorTarget: 'all'},
            ])
          }
        }}>
        <Menu.ItemText>
          {isMuted
            ? l`Unmute ${isCashtag ? tag : `#${tag}`}`
            : l`Mute ${isCashtag ? tag : `#${tag}`}`}
        </Menu.ItemText>
        <Menu.ItemIcon
          icon={isPreferencesLoading || pendingChange ? Loader : Mute}
        />
      </Menu.Item>
    </>
  )
}
