import {Fragment, memo} from 'react'
import {Keyboard, View} from 'react-native'
import {type ModerationCause} from '@bsky/sdk/moderation'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {type NavigationProp} from '#/lib/routes/types'
import {type Shadow} from '#/state/cache/types'
import {
  useConvoQuery,
  useMarkAsReadMutation,
} from '#/state/queries/messages/conversation'
import {useMuteConvo} from '#/state/queries/messages/mute-conversation'
import {
  unstableCacheProfileView,
  useProfileBlockMutationQueue,
} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {type ViewStyleProp} from '#/alf'
import {atoms as a} from '#/alf'
import {Button, ButtonIcon} from '#/components/Button'
import {AfterReportConversationDialog} from '#/components/dms/AfterReportConversationDialog'
import {AfterReportDialog} from '#/components/dms/AfterReportDialog'
import {BlockedByListDialog} from '#/components/dms/BlockedByListDialog'
import {LeaveConvoPrompt} from '#/components/dms/LeaveConvoPrompt'
import {
  type ConvoWithDetails,
  getConvoReportSubject,
} from '#/components/dms/util'
import {ArrowBoxLeft_Stroke2_Corner0_Rounded as ArrowBoxLeftIcon} from '#/components/icons/ArrowBoxLeft'
import {Bubble_Stroke2_Corner2_Rounded as BubbleIcon} from '#/components/icons/Bubble'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {DotGrid3x1_Stroke2_Corner0_Rounded as DotsHorizontalIcon} from '#/components/icons/DotGrid'
import {Flag_Stroke2_Corner0_Rounded as Flag} from '#/components/icons/Flag'
import {Mute_Stroke2_Corner0_Rounded as Mute} from '#/components/icons/Mute'
import {
  Person_Stroke2_Corner0_Rounded as Person,
  PersonCheck_Stroke2_Corner0_Rounded as PersonCheck,
  PersonX_Stroke2_Corner0_Rounded as PersonX,
} from '#/components/icons/Person'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as Unmute} from '#/components/icons/Speaker'
import * as InlineMenu from '#/components/InlineMenu'
import * as Menu from '#/components/Menu'
import {ReportDialog} from '#/components/moderation/ReportDialog'
import * as Prompt from '#/components/Prompt'
import * as Toast from '#/components/Toast'
import {IS_NATIVE} from '#/env'
import type * as bsky from '#/types/bsky'

let ConvoMenu = ({
  convo,
  profile,
  control,
  currentScreen,
  showMarkAsRead,
  hideTrigger,
  blockInfo,
  style,
}: {
  convo: ConvoWithDetails
  profile: Shadow<bsky.profile.AnyProfileView>
  control?: Menu.MenuControlProps
  currentScreen: 'list' | 'conversation'
  showMarkAsRead?: boolean
  hideTrigger?: boolean
  blockInfo: {
    listBlocks: ModerationCause[]
    userBlock?: ModerationCause
  }
  style?: ViewStyleProp['style']
}): React.ReactNode => {
  const {t: l} = useLingui()
  const queryClient = useQueryClient()
  const {currentAccount} = useSession()

  const leaveConvoControl = Prompt.usePromptControl()
  const reportControl = Prompt.usePromptControl()
  const blockedByListControl = Prompt.usePromptControl()
  const afterReportControl = Prompt.usePromptControl()

  const {listBlocks} = blockInfo

  const reportSubject = getConvoReportSubject(convo, currentAccount?.did)

  const trigger = hideTrigger ? null : (
    <InlineMenu.Trigger label={l`Chat settings`}>
      {({props}) => (
        <View style={[style]}>
          <Button
            label={props.accessibilityLabel}
            {...props}
            onPress={() => {
              Keyboard.dismiss()
              props.onPress()
            }}
            size="small"
            color="secondary"
            shape="round"
            variant="ghost"
            style={[a.bg_transparent]}>
            <ButtonIcon icon={DotsHorizontalIcon} size="md" />
          </Button>
        </View>
      )}
    </InlineMenu.Trigger>
  )
  const contentProps = {
    profile,
    showMarkAsRead,
    blockInfo,
    convo,
    canReport: !!reportSubject,
    leaveConvoControl,
    reportControl,
    blockedByListControl,
  }

  return (
    <>
      {/*
       * Native menus can only open from their trigger, so the chat list's
       * long-press menu, which has none, stays a sheet. On web every chat
       * list row has a trigger, so the dropdown keeps its lazy content.
       */}
      {trigger && IS_NATIVE ? (
        <InlineConvoMenu
          control={control}
          trigger={trigger}
          {...contentProps}
        />
      ) : (
        <Menu.Root control={control}>
          {trigger}
          <Menu.Outer>
            <MenuContent {...contentProps} />
          </Menu.Outer>
        </Menu.Root>
      )}
      <LeaveConvoPrompt
        control={leaveConvoControl}
        convoId={convo.view.id}
        currentScreen={currentScreen}
      />
      {reportSubject && (
        <ReportDialog
          subject={reportSubject}
          control={reportControl}
          onAfterSubmit={() => {
            unstableCacheProfileView(queryClient, profile)
            afterReportControl.open()
          }}
        />
      )}
      {convo.kind === 'group' ? (
        <AfterReportConversationDialog
          control={afterReportControl}
          currentScreen={currentScreen}
          params={{
            convoId: convo.view.id,
            did: profile.did,
          }}
        />
      ) : (
        <AfterReportDialog
          control={afterReportControl}
          currentScreen={currentScreen}
          params={{
            convoId: convo.view.id,
            did: profile.did,
          }}
        />
      )}
      <BlockedByListDialog
        control={blockedByListControl}
        listBlocks={listBlocks}
      />
    </>
  )
}
ConvoMenu = memo(ConvoMenu)

type MenuContentProps = {
  convo: ConvoWithDetails
  profile: Shadow<bsky.profile.AnyProfileView>
  canReport: boolean
  showMarkAsRead?: boolean
  blockInfo: {
    listBlocks: ModerationCause[]
    userBlock?: ModerationCause
  }
  leaveConvoControl: Prompt.PromptControlProps
  reportControl: Prompt.PromptControlProps
  blockedByListControl: Prompt.PromptControlProps
}

function InlineConvoMenu({
  control,
  trigger,
  ...props
}: MenuContentProps & {
  control?: InlineMenu.MenuControlProps
  trigger: React.ReactElement
}) {
  const sections = useConvoMenuSections(props)
  return (
    <InlineMenu.Root control={control}>
      {trigger}
      <InlineMenu.Outer>
        {sections.map((items, i) => (
          <Fragment key={i}>
            {i > 0 && <InlineMenu.Divider />}
            {items.map(item => (
              <InlineMenu.Item
                key={item.text}
                label={item.label}
                onPress={item.onPress}
                destructive={item.destructive}>
                <InlineMenu.ItemIcon icon={item.icon} />
                <InlineMenu.ItemText>{item.text}</InlineMenu.ItemText>
              </InlineMenu.Item>
            ))}
          </Fragment>
        ))}
      </InlineMenu.Outer>
    </InlineMenu.Root>
  )
}

/**
 * `Menu` only mounts its content while open, so a chat list row doesn't fetch
 * its convo until its menu opens.
 */
function MenuContent(props: MenuContentProps) {
  const sections = useConvoMenuSections(props)
  return sections.map((items, i) => (
    <Fragment key={i}>
      {i > 0 && <Menu.Divider />}
      <Menu.Group>
        {items.map(item => (
          <Menu.Item
            key={item.text}
            label={item.label}
            onPress={item.onPress}
            destructive={item.destructive}>
            <Menu.ItemIcon icon={item.icon} />
            <Menu.ItemText>{item.text}</Menu.ItemText>
          </Menu.Item>
        ))}
      </Menu.Group>
    </Fragment>
  ))
}

type ConvoMenuItem = {
  text: string
  label: string
  icon: React.ComponentType<SVGIconProps>
  onPress: () => void
  destructive?: boolean
}

/**
 * The menu's items, in sections. The native header renders them as an inline
 * menu, and the chat list's long-press sheet and web as a regular one.
 */
function useConvoMenuSections({
  convo: initialConvo,
  profile,
  canReport,
  showMarkAsRead,
  blockInfo,
  leaveConvoControl,
  reportControl,
  blockedByListControl,
}: MenuContentProps): ConvoMenuItem[][] {
  const navigation = useNavigation<NavigationProp>()
  const {t: l} = useLingui()
  const {mutate: markAsRead} = useMarkAsReadMutation()

  const {listBlocks, userBlock} = blockInfo
  const isBlocking = userBlock || !!listBlocks.length
  const isDeletedAccount = profile.handle === 'missing.invalid'
  const isGroupConvo = initialConvo.kind === 'group'

  const convoId = initialConvo.view.id
  const {data: convo} = useConvoQuery({convoId})

  const {mutate: muteConvo} = useMuteConvo(convoId, {
    onSuccess: data => {
      if (data.convo.muted) {
        Toast.show(l({message: 'Chat muted', context: 'toast'}))
      } else {
        Toast.show(l({message: 'Chat unmuted', context: 'toast'}))
      }
    },
    onError: () => {
      Toast.show(l`Could not mute chat`, {
        type: 'error',
      })
    },
  })

  const [queueBlock, queueUnblock] = useProfileBlockMutationQueue(profile)

  /*
   * On iOS, the native menu opens without running the trigger's `onPress`,
   * so the keyboard can still be up when an item opens a prompt.
   */
  const openPrompt = (control: Prompt.PromptControlProps) => {
    Keyboard.dismiss()
    control.open()
  }

  const toggleBlock = () => {
    if (listBlocks.length) {
      openPrompt(blockedByListControl)
      return
    }

    if (userBlock) {
      void queueUnblock()
    } else {
      void queueBlock()
    }
  }

  const leave: ConvoMenuItem = {
    text: l`Leave conversation`,
    label: l`Leave conversation`,
    icon: ArrowBoxLeftIcon,
    onPress: () => openPrompt(leaveConvoControl),
    destructive: true,
  }

  if (isDeletedAccount) {
    return [[leave]]
  }

  const general: ConvoMenuItem[] = []
  if (showMarkAsRead) {
    general.push({
      text: l`Mark as read`,
      label: l`Mark as read`,
      icon: BubbleIcon,
      onPress: () => markAsRead({convoId}),
    })
  }
  if (!isGroupConvo) {
    general.push({
      text: l`Go to profile`,
      label: l`Go to user's profile`,
      icon: Person,
      onPress: () => navigation.navigate('Profile', {name: profile.did}),
    })
  }
  const muteText = convo?.muted ? l`Unmute conversation` : l`Mute conversation`
  general.push({
    text: muteText,
    label: muteText,
    icon: convo?.muted ? Unmute : Mute,
    onPress: () => muteConvo({mute: !convo?.muted}),
  })

  const moderation: ConvoMenuItem[] = []
  if (!isGroupConvo) {
    moderation.push({
      text: isBlocking ? l`Unblock account` : l`Block account`,
      label: isBlocking ? l`Unblock account` : l`Block account`,
      icon: isBlocking ? PersonCheck : PersonX,
      onPress: toggleBlock,
      destructive: true,
    })
  }
  if (canReport) {
    moderation.push({
      text: l`Report conversation`,
      label: l`Report conversation`,
      icon: Flag,
      onPress: () => openPrompt(reportControl),
      destructive: true,
    })
  }

  return [general, moderation, [leave]].filter(items => items.length > 0)
}

export {ConvoMenu}
