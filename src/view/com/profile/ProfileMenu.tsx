import {memo, useCallback, useMemo} from 'react'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'
import {useQueryClient} from '@tanstack/react-query'

import {makeProfileLink} from '#/lib/routes/links'
import {type NavigationProp} from '#/lib/routes/types'
import {shareUrl, simpleShareText} from '#/lib/sharing'
import {toShareUrl} from '#/lib/strings/url-helpers'
import {type Shadow} from '#/state/cache/types'
import {
  RQKEY as profileQueryKey,
  useProfileBlockMutationQueue,
  useProfileFollowMutationQueue,
  useProfileMuteMutationQueue,
  useProfileMuteRepostsMutationQueue,
} from '#/state/queries/profile'
import {useSession} from '#/state/session'
import {EventStopper} from '#/view/com/util/EventStopper'
import {Button, ButtonIcon} from '#/components/Button'
import {useDialogControl} from '#/components/Dialog'
import {UserAddRemoveListsDialog} from '#/components/dialogs/lists/UserAddRemoveListsDialog'
import {StarterPackDialog} from '#/components/dialogs/StarterPackDialog'
import {ArrowOutOfBoxModified_Stroke2_Corner2_Rounded as ArrowOutOfBoxIcon} from '#/components/icons/ArrowOutOfBox'
import {ChainLink_Stroke2_Corner0_Rounded as ChainLinkIcon} from '#/components/icons/ChainLink'
import {CircleCheck_Stroke2_Corner0_Rounded as CircleCheckIcon} from '#/components/icons/CircleCheck'
import {CircleX_Stroke2_Corner0_Rounded as CircleXIcon} from '#/components/icons/CircleX'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import {DotGrid3x1_Stroke2_Corner0_Rounded as EllipsisIcon} from '#/components/icons/DotGrid'
import {Flag_Stroke2_Corner0_Rounded as FlagIcon} from '#/components/icons/Flag'
import {ListSparkle_Stroke2_Corner0_Rounded as ListIcon} from '#/components/icons/ListSparkle'
import {Live_Stroke2_Corner0_Rounded as LiveIcon} from '#/components/icons/Live'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {Mute_Stroke2_Corner0_Rounded as MuteIcon} from '#/components/icons/Mute'
import {PeopleRemove2_Stroke2_Corner0_Rounded as UserMinusIcon} from '#/components/icons/PeopleRemove2'
import {
  PersonCheck_Stroke2_Corner0_Rounded as PersonCheckIcon,
  PersonX_Stroke2_Corner0_Rounded as PersonXIcon,
} from '#/components/icons/Person'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {
  Repost_Stroke2_Corner0_Rounded as RepostIcon,
  RepostStrike_Stroke2_Corner0_Rounded as RepostStrikeIcon,
} from '#/components/icons/Repost'
import {SpeakerVolumeFull_Stroke2_Corner0_Rounded as UnmuteIcon} from '#/components/icons/Speaker'
import {StarterPack_Stroke2_Corner0_Rounded as StarterPackIcon} from '#/components/icons/StarterPack'
import * as InlineMenu from '#/components/InlineMenu'
import {BlockDialog} from '#/components/moderation/BlockDialog'
import {
  ReportDialog,
  useReportDialogControl,
} from '#/components/moderation/ReportDialog'
import * as Prompt from '#/components/Prompt'
import {ShareSheet} from '#/components/ShareDialog/ShareSheet'
import * as Toast from '#/components/Toast'
import {useFullVerificationState} from '#/components/verification'
import {VerificationCreatePrompt} from '#/components/verification/VerificationCreatePrompt'
import {VerificationRemovePrompt} from '#/components/verification/VerificationRemovePrompt'
import {useAnalytics} from '#/analytics'
import {IS_NATIVE, IS_WEB} from '#/env'
import {useActorStatus, useLiveNowConfig} from '#/features/liveNow'
import {EditLiveDialog} from '#/features/liveNow/components/EditLiveDialog'
import {GoLiveDialog} from '#/features/liveNow/components/GoLiveDialog'
import {GoLiveDisabledDialog} from '#/features/liveNow/components/GoLiveDisabledDialog'
import {
  ReportLinkDialog,
  useReportableProfileLinks,
} from '#/features/profileLinks'
import {type app} from '#/lexicons'
import {useDevMode} from '#/storage/hooks/dev-mode'

let ProfileMenu = ({
  profile,
}: {
  profile: Shadow<app.bsky.actor.defs.ProfileViewDetailed>
}): React.ReactNode => {
  const ax = useAnalytics()
  const {t: l} = useLingui()
  const {currentAccount, hasSession} = useSession()
  const reportDialogControl = useReportDialogControl()
  const queryClient = useQueryClient()
  const navigation = useNavigation<NavigationProp>()
  const isSelf = currentAccount?.did === profile.did
  const isFollowing = profile.viewer?.following
  const isBlocked = profile.viewer?.blocking || profile.viewer?.blockedBy
  const isFollowingBlockedAccount = isFollowing && isBlocked
  const isLabelerAndNotBlocked = !!profile.associated?.labeler && !isBlocked
  const [devModeEnabled] = useDevMode()
  const verification = useFullVerificationState({profile})
  const {canGoLive} = useLiveNowConfig()
  const status = useActorStatus(profile)

  const [queueMute, queueUnmute] = useProfileMuteMutationQueue(profile)
  const [queueMuteReposts, queueUnmuteReposts] =
    useProfileMuteRepostsMutationQueue(profile)
  const [queueBlock, queueUnblock] = useProfileBlockMutationQueue(profile)
  const [queueFollow, queueUnfollow] = useProfileFollowMutationQueue(
    profile,
    'ProfileMenu',
  )

  const blockPromptControl = Prompt.usePromptControl()
  const loggedOutWarningPromptControl = Prompt.usePromptControl()
  const goLiveDialogControl = useDialogControl()
  const goLiveDisabledDialogControl = useDialogControl()
  const addToStarterPacksDialogControl = useDialogControl()
  const addToListsDialogControl = useDialogControl()
  const reportLinkDialogControl = useDialogControl()
  const shareSheetControl = useDialogControl()
  const reportableLinks = useReportableProfileLinks(profile)

  const showLoggedOutWarning = useMemo(() => {
    return (
      profile.did !== currentAccount?.did &&
      !!profile.labels?.find(label => label.val === '!no-unauthenticated')
    )
  }, [currentAccount, profile])

  const invalidateProfileQuery = useCallback(() => {
    void queryClient.invalidateQueries({
      queryKey: profileQueryKey(profile.did),
    })
  }, [queryClient, profile.did])

  const onPressAddToStarterPacks = useCallback(() => {
    ax.metric('profile:addToStarterPack', {})
    addToStarterPacksDialogControl.open()
  }, [addToStarterPacksDialogControl, ax])

  const onPressShare = useCallback(() => {
    void shareUrl(toShareUrl(makeProfileLink(profile)))
  }, [profile])

  const onPressAddRemoveLists = useCallback(() => {
    addToListsDialogControl.open()
  }, [addToListsDialogControl])

  const onPressMuteAccount = useCallback(async () => {
    if (profile.viewer?.muted) {
      try {
        await queueUnmute()
        Toast.show(l({message: 'Account unmuted', context: 'toast'}))
      } catch (err) {
        const e = err as Error
        if (e?.name !== 'AbortError') {
          ax.logger.error('Failed to unmute account', {message: e})
          Toast.show(l`There was an issue! ${e.toString()}`, {
            type: 'error',
          })
        }
      }
    } else {
      try {
        await queueMute()
        Toast.show(l({message: 'Account muted', context: 'toast'}))
      } catch (err) {
        const e = err as Error
        if (e?.name !== 'AbortError') {
          ax.logger.error('Failed to mute account', {message: e})
          Toast.show(l`There was an issue! ${e.toString()}`, {
            type: 'error',
          })
        }
      }
    }
  }, [ax, profile.viewer?.muted, queueUnmute, l, queueMute])

  const onPressMuteReposts = useCallback(async () => {
    if (profile.viewer?.mutedOnlyReposts) {
      try {
        await queueUnmuteReposts()
        Toast.show(
          l({message: 'Reposts will be shown in feeds', context: 'toast'}),
        )
      } catch (err) {
        const e = err as Error
        if (e?.name !== 'AbortError') {
          ax.logger.error('Failed to show reposts', {message: e})
          Toast.show(l`There was an issue! ${e.toString()}`, {
            type: 'error',
          })
        }
      }
    } else {
      try {
        await queueMuteReposts()
        Toast.show(
          l({message: 'Reposts will be hidden in feeds', context: 'toast'}),
        )
      } catch (err) {
        const e = err as Error
        if (e?.name !== 'AbortError') {
          ax.logger.error('Failed to hide reposts', {message: e})
          Toast.show(l`There was an issue! ${e.toString()}`, {
            type: 'error',
          })
        }
      }
    }
  }, [ax, profile.viewer, queueUnmuteReposts, l, queueMuteReposts])

  const blockAccount = useCallback(async () => {
    if (profile.viewer?.blocking) {
      try {
        await queueUnblock()
        Toast.show(l({message: 'Account unblocked', context: 'toast'}))
      } catch (err) {
        const e = err as Error
        if (e?.name !== 'AbortError') {
          ax.logger.error('Failed to unblock account', {message: e})
          Toast.show(l`There was an issue! ${e.toString()}`, {
            type: 'error',
          })
        }
      }
    } else {
      try {
        await queueBlock()
        Toast.show(l({message: 'Account blocked', context: 'toast'}))
      } catch (err) {
        const e = err as Error
        if (e?.name !== 'AbortError') {
          ax.logger.error('Failed to block account', {message: e})
          Toast.show(l`There was an issue! ${e.toString()}`, {
            type: 'error',
          })
        }
      }
    }
  }, [ax, profile.viewer?.blocking, l, queueUnblock, queueBlock])

  const onPressFollowAccount = useCallback(async () => {
    try {
      await queueFollow()
      Toast.show(l({message: 'Account followed', context: 'toast'}))
    } catch (err) {
      const e = err as Error
      if (e?.name !== 'AbortError') {
        ax.logger.error('Failed to follow account', {message: e})
        Toast.show(l`There was an issue! ${e.toString()}`, {
          type: 'error',
        })
      }
    }
  }, [l, ax, queueFollow])

  const onPressUnfollowAccount = useCallback(async () => {
    try {
      await queueUnfollow()
      Toast.show(l({message: 'Account unfollowed', context: 'toast'}))
    } catch (err) {
      const e = err as Error
      if (e?.name !== 'AbortError') {
        ax.logger.error('Failed to unfollow account', {message: e})
        Toast.show(l`There was an issue! ${e.toString()}`, {
          type: 'error',
        })
      }
    }
  }, [l, ax, queueUnfollow])

  const onPressReportAccount = useCallback(() => {
    reportDialogControl.open()
  }, [reportDialogControl])

  const onPressShareATUri = useCallback(() => {
    void simpleShareText(`at://${profile.did}`)
  }, [profile.did])

  const onPressShareDID = useCallback(() => {
    void simpleShareText(profile.did)
  }, [profile.did])

  const onPressSearch = useCallback(() => {
    navigation.navigate('ProfileSearch', {name: profile.handle})
  }, [navigation, profile.handle])

  const verificationCreatePromptControl = Prompt.usePromptControl()
  const verificationRemovePromptControl = Prompt.usePromptControl()
  const currentAccountVerifications =
    profile.verification?.verifications?.filter(v => {
      return v.issuer === currentAccount?.did
    }) ?? []

  return (
    <EventStopper onKeyDown={false}>
      <InlineMenu.Root>
        <InlineMenu.Trigger label={l`More options`}>
          {({props}) => {
            return (
              <Button
                {...props}
                testID="profileHeaderDropdownBtn"
                label={l`More options`}
                // hitSlop reaches outside parent views on iOS, so the
                // left inset must stay within half of the 4pt row gap or
                // it steals taps from the adjacent header button
                hitSlop={{top: 6, bottom: 6, left: 2, right: 12}}
                variant="solid"
                color="secondary"
                size="small"
                shape="round">
                <ButtonIcon icon={EllipsisIcon} size="sm" />
              </Button>
            )
          }}
        </InlineMenu.Trigger>

        <InlineMenu.Outer style={{minWidth: 170}}>
          <InlineMenu.Item
            testID="profileHeaderDropdownShareBtn"
            label={IS_WEB ? l`Copy link to profile` : l`Share via...`}
            onPress={() => {
              if (IS_NATIVE) {
                // the sheet shows the logged-out warning itself
                shareSheetControl.open()
              } else if (showLoggedOutWarning) {
                loggedOutWarningPromptControl.open()
              } else {
                onPressShare()
              }
            }}>
            <InlineMenu.ItemText>
              {IS_WEB ? l`Copy link to profile` : l`Share via...`}
            </InlineMenu.ItemText>
            <InlineMenu.ItemIcon
              icon={IS_WEB ? ChainLinkIcon : ArrowOutOfBoxIcon}
            />
          </InlineMenu.Item>
          <InlineMenu.Item
            testID="profileHeaderDropdownSearchBtn"
            label={l`Search posts`}
            onPress={onPressSearch}>
            <InlineMenu.ItemText>{l`Search posts`}</InlineMenu.ItemText>
            <InlineMenu.ItemIcon icon={SearchIcon} />
          </InlineMenu.Item>
          {hasSession && (
            <>
              <InlineMenu.Divider />
              {!isSelf && (
                <>
                  {(isLabelerAndNotBlocked || isFollowingBlockedAccount) && (
                    <InlineMenu.Item
                      testID="profileHeaderDropdownFollowBtn"
                      label={
                        isFollowing ? l`Unfollow account` : l`Follow account`
                      }
                      onPress={
                        isFollowing
                          ? () => void onPressUnfollowAccount()
                          : () => void onPressFollowAccount()
                      }>
                      <InlineMenu.ItemText>
                        {isFollowing ? l`Unfollow account` : l`Follow account`}
                      </InlineMenu.ItemText>
                      <InlineMenu.ItemIcon
                        icon={isFollowing ? UserMinusIcon : PlusIcon}
                      />
                    </InlineMenu.Item>
                  )}
                </>
              )}
              <InlineMenu.Item
                testID="profileHeaderDropdownStarterPackAddRemoveBtn"
                label={l`Add to Starter Packs`}
                onPress={onPressAddToStarterPacks}>
                <InlineMenu.ItemText>
                  {l`Add to Starter Packs`}
                </InlineMenu.ItemText>
                <InlineMenu.ItemIcon icon={StarterPackIcon} />
              </InlineMenu.Item>
              <InlineMenu.Item
                testID="profileHeaderDropdownListAddRemoveBtn"
                label={l`Add to lists`}
                onPress={onPressAddRemoveLists}>
                <InlineMenu.ItemText>{l`Add to lists`}</InlineMenu.ItemText>
                <InlineMenu.ItemIcon icon={ListIcon} />
              </InlineMenu.Item>
              {isSelf && canGoLive && (
                <InlineMenu.Item
                  testID="profileHeaderDropdownListAddRemoveBtn"
                  label={
                    status.isDisabled
                      ? l`Go live (disabled)`
                      : status.isActive
                        ? l`Edit live status`
                        : l`Go live`
                  }
                  onPress={() => {
                    if (status.isDisabled) {
                      goLiveDisabledDialogControl.open()
                    } else {
                      goLiveDialogControl.open()
                    }
                  }}>
                  <InlineMenu.ItemText>
                    {status.isDisabled
                      ? l`Go live (disabled)`
                      : status.isActive
                        ? l`Edit live status`
                        : l`Go live`}
                  </InlineMenu.ItemText>
                  <InlineMenu.ItemIcon icon={LiveIcon} />
                </InlineMenu.Item>
              )}
              {verification.viewer.role === 'verifier' &&
                !verification.profile.isViewer &&
                (verification.viewer.hasIssuedVerification ? (
                  <InlineMenu.Item
                    testID="profileHeaderDropdownVerificationRemoveButton"
                    label={l`Remove verification`}
                    onPress={() => verificationRemovePromptControl.open()}>
                    <InlineMenu.ItemText>
                      {l`Remove verification`}
                    </InlineMenu.ItemText>
                    <InlineMenu.ItemIcon icon={CircleXIcon} />
                  </InlineMenu.Item>
                ) : (
                  <InlineMenu.Item
                    testID="profileHeaderDropdownVerificationCreateButton"
                    label={l`Verify account`}
                    onPress={() => verificationCreatePromptControl.open()}>
                    <InlineMenu.ItemText>
                      {l`Verify account`}
                    </InlineMenu.ItemText>
                    <InlineMenu.ItemIcon icon={CircleCheckIcon} />
                  </InlineMenu.Item>
                ))}
              {!isSelf && (
                <>
                  {!profile.viewer?.blocking &&
                    !profile.viewer?.mutedByList && (
                      <>
                        {!profile.viewer?.muted && (
                          <InlineMenu.Item
                            testID="profileHeaderDropdownMuteRepostsBtn"
                            label={
                              profile.viewer?.mutedOnlyReposts
                                ? l`Show reposts in feeds`
                                : l`Hide reposts in feeds`
                            }
                            onPress={() => void onPressMuteReposts()}>
                            <InlineMenu.ItemText>
                              {profile.viewer?.mutedOnlyReposts
                                ? l`Show reposts in feeds`
                                : l`Hide reposts in feeds`}
                            </InlineMenu.ItemText>
                            <InlineMenu.ItemIcon
                              icon={
                                profile.viewer?.mutedOnlyReposts
                                  ? RepostIcon
                                  : RepostStrikeIcon
                              }
                            />
                          </InlineMenu.Item>
                        )}
                        <InlineMenu.Item
                          testID="profileHeaderDropdownMuteBtn"
                          label={
                            profile.viewer?.muted
                              ? l`Unmute account`
                              : l`Mute account`
                          }
                          onPress={() => void onPressMuteAccount()}>
                          <InlineMenu.ItemText>
                            {profile.viewer?.muted
                              ? l`Unmute account`
                              : l`Mute account`}
                          </InlineMenu.ItemText>
                          <InlineMenu.ItemIcon
                            icon={profile.viewer?.muted ? UnmuteIcon : MuteIcon}
                          />
                        </InlineMenu.Item>
                      </>
                    )}
                  {!profile.viewer?.blockingByList && (
                    <InlineMenu.Item
                      testID="profileHeaderDropdownBlockBtn"
                      label={
                        profile.viewer?.blocking
                          ? l`Unblock account`
                          : l`Block account`
                      }
                      onPress={() => blockPromptControl.open()}>
                      <InlineMenu.ItemText>
                        {profile.viewer?.blocking
                          ? l`Unblock account`
                          : l`Block account`}
                      </InlineMenu.ItemText>
                      <InlineMenu.ItemIcon
                        icon={
                          profile.viewer?.blocking
                            ? PersonCheckIcon
                            : PersonXIcon
                        }
                      />
                    </InlineMenu.Item>
                  )}
                  <InlineMenu.Item
                    testID="profileHeaderDropdownReportBtn"
                    label={l`Report account`}
                    onPress={onPressReportAccount}>
                    <InlineMenu.ItemText>
                      {l`Report account`}
                    </InlineMenu.ItemText>
                    <InlineMenu.ItemIcon icon={FlagIcon} />
                  </InlineMenu.Item>
                  {reportableLinks.length > 0 && (
                    <InlineMenu.Item
                      testID="profileHeaderDropdownReportLinkBtn"
                      label={l`Report a link`}
                      onPress={() => reportLinkDialogControl.open()}>
                      <InlineMenu.ItemText>
                        {l`Report a link`}
                      </InlineMenu.ItemText>
                      <InlineMenu.ItemIcon icon={FlagIcon} />
                    </InlineMenu.Item>
                  )}
                </>
              )}
            </>
          )}
          {devModeEnabled ? (
            <>
              <InlineMenu.Divider />
              <InlineMenu.Item
                testID="profileHeaderDropdownShareATURIBtn"
                label={l`Copy at:// URI`}
                onPress={onPressShareATUri}>
                <InlineMenu.ItemText>{l`Copy at:// URI`}</InlineMenu.ItemText>
                <InlineMenu.ItemIcon icon={ClipboardIcon} />
              </InlineMenu.Item>
              <InlineMenu.Item
                testID="profileHeaderDropdownShareDIDBtn"
                label={l`Copy DID`}
                onPress={onPressShareDID}>
                <InlineMenu.ItemText>{l`Copy DID`}</InlineMenu.ItemText>
                <InlineMenu.ItemIcon icon={ClipboardIcon} />
              </InlineMenu.Item>
            </>
          ) : null}
        </InlineMenu.Outer>
      </InlineMenu.Root>
      <StarterPackDialog
        control={addToStarterPacksDialogControl}
        targetDid={profile.did}
      />
      <UserAddRemoveListsDialog
        control={addToListsDialogControl}
        profile={profile}
        onAdd={invalidateProfileQuery}
        onRemove={invalidateProfileQuery}
      />
      <ReportDialog
        control={reportDialogControl}
        showSuccessToast
        subject={{
          ...profile,
          $type: 'app.bsky.actor.defs#profileViewDetailed',
        }}
      />
      {reportableLinks.length > 0 && (
        <ReportLinkDialog
          control={reportLinkDialogControl}
          links={reportableLinks}
        />
      )}
      <BlockDialog
        control={blockPromptControl}
        profile={profile}
        onBlock={blockAccount}
      />
      {IS_NATIVE && (
        <ShareSheet
          control={shareSheetControl}
          subject={{
            type: 'profile',
            uri: `at://${profile.did}`,
            authorDid: profile.did,
            url: toShareUrl(makeProfileLink(profile)),
            title: l({
              message: `@${profile.handle} on Bluesky`,
              comment:
                'Prefilled subject line when sharing a profile to email or Reddit',
            }),
            loggedInOnlyNotice: showLoggedOutWarning
              ? l`This profile is only visible to logged-in users.`
              : undefined,
          }}
        />
      )}
      <Prompt.Basic
        control={loggedOutWarningPromptControl}
        title={l`Note about sharing`}
        description={l`This profile is only visible to logged-in users. It won't be visible to people who aren't signed in.`}
        onConfirm={onPressShare}
        confirmButtonCta={l`Share anyway`}
      />
      <VerificationCreatePrompt
        control={verificationCreatePromptControl}
        profile={profile}
      />
      <VerificationRemovePrompt
        control={verificationRemovePromptControl}
        profile={profile}
        verifications={currentAccountVerifications}
      />
      {status.isDisabled ? (
        <GoLiveDisabledDialog
          control={goLiveDisabledDialogControl}
          status={status}
        />
      ) : status.isActive ? (
        <EditLiveDialog
          control={goLiveDialogControl}
          status={status}
          embed={status.embed}
        />
      ) : (
        <GoLiveDialog control={goLiveDialogControl} profile={profile} />
      )}
    </EventStopper>
  )
}

ProfileMenu = memo(ProfileMenu)
export {ProfileMenu}
