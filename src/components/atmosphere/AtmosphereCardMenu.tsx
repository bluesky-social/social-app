import {View} from 'react-native'
import * as Clipboard from 'expo-clipboard'
import {parseAtUriString} from '@atproto/syntax'
import {useLingui} from '@lingui/react/macro'
import {useNavigation} from '@react-navigation/native'

import {useOpenLink} from '#/lib/hooks/useOpenLink'
import {type NavigationProp} from '#/lib/routes/types'
import {useSession} from '#/state/session'
import {useAtmosphereFeedback} from '#/screens/Atmosphere/feedback'
import {
  useAtmosphereContentContext,
  useLogProfilePress,
} from '#/screens/Atmosphere/metrics/context'
import {atoms as a} from '#/alf'
import {
  CHIP_PADDING_Y,
  useActionChip,
} from '#/components/atmosphere/ActionChips'
import {AppThemeProvider} from '#/components/atmosphere/AppThemeProvider'
import {getAtmosphereProvider} from '#/components/atmosphere/providers'
import {useAtmosphereShareMenu} from '#/components/atmosphere/useAtmosphereShareMenu'
import {Button, ButtonIcon} from '#/components/Button'
import {type ItemFocusProps} from '#/components/Gallery'
import {Clipboard_Stroke2_Corner2_Rounded as ClipboardIcon} from '#/components/icons/Clipboard'
import {DotGrid3x1_Stroke2_Corner0_Rounded as EllipsisIcon} from '#/components/icons/DotGrid'
import {
  EmojiSad_Stroke2_Corner0_Rounded as EmojiSad,
  EmojiSmile_Stroke2_Corner0_Rounded as EmojiSmile,
} from '#/components/icons/Emoji'
import {Person_Stroke2_Corner0_Rounded as PersonIcon} from '#/components/icons/Person'
import {SquareArrowTopRight_Stroke2_Corner0_Rounded as ExternalLinkIcon} from '#/components/icons/Square'
import {Warning_Stroke2_Corner0_Rounded as WarningIcon} from '#/components/icons/Warning'
import * as Menu from '#/components/Menu'
import {
  getAssociatedReportSubjects,
  useGetCopyForSubject,
  useGlobalReportDialogControl,
} from '#/components/moderation/ReportDialog'
import * as Toast from '#/components/Toast'
import {useAnalytics} from '#/analytics'
import {type Metrics} from '#/analytics/metrics'
import {type app, place, site, social} from '#/lexicons'
import {useDevMode} from '#/storage/hooks/dev-mode'

const BUTTON_VISUAL_ADJUSTMENT = 4

/** A round chip as tall as the like and share chips: a small icon and their padding. */
const CHIP_SIZE = 16 + CHIP_PADDING_Y * 2

/**
 * The records behind a card whose AT URIs dev mode can copy. An article's
 * view also lists its publication; a gallery's lists its photos, which we skip.
 */
const DEV_RECORD_TYPES = {
  article: [site.standard.document.$type, site.standard.publication.$type],
  photo: [social.grain.gallery.$type],
  publication: [site.standard.publication.$type],
  livestream: [place.stream.livestream.$type],
} as const

/**
 * Top-right options menu for Atmosphere cards. Render it as a sibling
 * of the card's primary link, never inside it, so the two stay un-nested.
 * Sharing actions always use the card's external URL (`item.uri`).
 * `children` are extra `Menu.Item`s shown before Report.
 */
export function AtmosphereCardMenu({
  type,
  item,
  reportableTypes,
  author,
  focusProps,
  inline = false,
  transparent = false,
  includeSharing = type === 'publication' || type === 'livestream',
  offsetY = 0,
  offsetX = 0,
  children,
}: (
  | {type: 'article'; item: app.bsky.embed.external.ViewArticle}
  | {type: 'photo'; item: app.bsky.embed.external.ViewGallery}
  | {type: 'publication'; item: app.bsky.embed.external.ViewArticlePublication}
  | {type: 'livestream'; item: app.bsky.embed.external.ViewLivestream}
) & {
  /**
   * Collections whose associated records may be reported from this card.
   */
  reportableTypes: readonly string[]
  /**
   * Omit when the card can't tell who owns the content; the profile action is
   * then left out.
   */
  author?: app.bsky.actor.defs.ProfileViewBasic
  focusProps?: ItemFocusProps
  /**
   * Renders in the parent's layout, e.g. a card's footer row, instead of
   * pinned to the card's top-right corner. The offsets are then ignored.
   */
  inline?: boolean
  /** Only shows the dots at rest, with a background on hover or press. */
  transparent?: boolean
  /**
   * Starts the menu with the share actions. Defaults to on for cards without
   * their own share button: publications and livestreams.
   */
  includeSharing?: boolean
  /**
   * Distance from the card's top edge.
   */
  offsetY?: number
  /**
   * Distance from the card's right edge.
   */
  offsetX?: number
  /**
   * Extra `Menu.Item`s shown after the view/profile actions and before Report.
   * Pass `Menu.Item`s directly; native menu groups drop any other children.
   */
  children?: React.ReactNode
}) {
  const chip = useActionChip()
  const {t: l} = useLingui()
  const navigation = useNavigation<NavigationProp>()
  const openLink = useOpenLink({preferNativeApp: type === 'photo'})
  const {hasSession} = useSession()
  const ax = useAnalytics()
  const logProfilePress = useLogProfilePress('cardMenu')
  const content = useAtmosphereContentContext()
  const sendFeedback = useAtmosphereFeedback()
  const logAction = (
    action: Metrics['atmosphere:menu:action']['action'],
    reportCollection?: string,
  ) => {
    if (!content) return
    ax.metric('atmosphere:menu:action', {...content, action, reportCollection})
  }
  const menuControl = Menu.useMenuControl()
  /** Logs every way the menu opens: press, keyboard (web), and so on. */
  const loggedMenuControl: Menu.MenuControlProps = {
    ...menuControl,
    open: (...args) => {
      if (content) ax.metric('atmosphere:menu:opened', content)
      menuControl.open(...args)
    },
  }
  const reportDialogControl = useGlobalReportDialogControl()
  const getReportCopy = useGetCopyForSubject()
  const [devModeEnabled] = useDevMode()
  const sharing = useAtmosphereShareMenu(item)
  let labels: {trigger: string; view: string; report: string}
  switch (type) {
    case 'article': {
      const provider = getAtmosphereProvider(item.providerId)
      labels = {
        trigger: l`Article options`,
        view: provider
          ? l({
              message: `Read on ${provider.name}`,
              comment:
                'Menu item that opens an article on the platform it was published with, e.g. “Read on Leaflet”',
            })
          : l`View article`,
        report: l`Report article`,
      }
      break
    }
    case 'photo': {
      const provider = getAtmosphereProvider(item.providerId)
      labels = {
        trigger: l`Photo options`,
        view: provider
          ? l({
              message: `View on ${provider.name}`,
              comment:
                'Menu item that opens a photo gallery in the app it was posted with, e.g. “View on Grain”',
            })
          : l`View photo`,
        report: l`Report photo`,
      }
      break
    }
    case 'publication':
      labels = {
        trigger: l`Publication options`,
        view: l`View publication`,
        report: l`Report publication`,
      }
      break
    case 'livestream':
      labels = {
        trigger: l`Livestream options`,
        view: l`View livestream`,
        report: l`Report livestream`,
      }
      break
  }

  const getCopyUriLabel = (collection: string) => {
    switch (collection) {
      case site.standard.document.$type:
        return l`Copy article AT URI`
      case site.standard.publication.$type:
        return l`Copy publication AT URI`
      case social.grain.gallery.$type:
        return l`Copy gallery AT URI`
      default:
        return l`Copy livestream AT URI`
    }
  }

  const reportTargets = getAssociatedReportSubjects(item.associatedRefs).filter(
    ({parsedSubject}) =>
      'nsid' in parsedSubject && reportableTypes.includes(parsedSubject.nsid),
  )

  const devRecords = devModeEnabled
    ? (item.associatedRefs ?? []).flatMap(({uri}) => {
        const parsed = parseAtUriString(uri)
        const recordTypes: readonly string[] = DEV_RECORD_TYPES[type]
        const collection = parsed.success ? parsed.value.collection : undefined
        return collection && recordTypes.includes(collection)
          ? [{uri, collection}]
          : []
      })
    : []

  return (
    <View
      style={
        inline
          ? undefined
          : [
              a.absolute,
              a.z_10,
              {
                top: offsetY > 0 ? offsetY - BUTTON_VISUAL_ADJUSTMENT : 0,
                right: offsetX > 0 ? offsetX - BUTTON_VISUAL_ADJUSTMENT : 0,
              },
            ]
      }>
      <Menu.Root control={loggedMenuControl}>
        <Menu.Trigger label={labels.trigger}>
          {({props}) => (
            <Button
              {...props}
              testID="atmosphereCardMenuTrigger"
              label={labels.trigger}
              size="tiny"
              shape="round"
              color="secondary"
              variant="ghost"
              style={[
                transparent && a.bg_transparent,
                chip && {
                  width: CHIP_SIZE,
                  height: CHIP_SIZE,
                  backgroundColor: chip.backgroundColor,
                },
              ]}
              hitSlop={8}
              tabIndex={focusProps?.tabIndex}
              onFocus={() => {
                props.onFocus()
                focusProps?.onFocus()
              }}>
              {chip ? (
                <EllipsisIcon size="sm" fill={chip.color} />
              ) : (
                <ButtonIcon icon={EllipsisIcon} size="sm" />
              )}
            </Button>
          )}
        </Menu.Trigger>
        {/* Cards can force a theme, but their menus follow the app's. */}
        <AppThemeProvider>
          <Menu.Outer>
            {includeSharing && (
              <>
                {sharing.items}
                <Menu.Divider />
              </>
            )}
            {sendFeedback && hasSession && (
              <>
                <Menu.Group>
                  <Menu.Item
                    testID="atmosphereCardShowMore"
                    label={l`Show more like this`}
                    onPress={() => {
                      sendFeedback('app.bsky.feed.defs#requestMore')
                      Toast.show(
                        l({
                          message: 'Feedback sent to feed operator',
                          context: 'toast',
                        }),
                      )
                    }}>
                    <Menu.ItemText>{l`Show more like this`}</Menu.ItemText>
                    <Menu.ItemIcon icon={EmojiSmile} position="right" />
                  </Menu.Item>
                  <Menu.Item
                    testID="atmosphereCardShowLess"
                    label={l`Show less like this`}
                    onPress={() => {
                      sendFeedback('app.bsky.feed.defs#requestLess')
                      Toast.show(
                        l({
                          message: 'Feedback sent to feed operator',
                          context: 'toast',
                        }),
                      )
                    }}>
                    <Menu.ItemText>{l`Show less like this`}</Menu.ItemText>
                    <Menu.ItemIcon icon={EmojiSad} position="right" />
                  </Menu.Item>
                </Menu.Group>
                <Menu.Divider />
              </>
            )}
            <Menu.Group>
              <Menu.Item
                label={labels.view}
                onPress={() => {
                  logAction('viewExternal')
                  sendFeedback?.('app.bsky.feed.defs#clickthroughItem')
                  openLink(item.uri)
                }}>
                <Menu.ItemText>{labels.view}</Menu.ItemText>
                <Menu.ItemIcon icon={ExternalLinkIcon} position="right" />
              </Menu.Item>
              {author && (
                <Menu.Item
                  label={l`View author profile`}
                  onPress={() => {
                    logAction('viewProfile')
                    sendFeedback?.('app.bsky.feed.defs#clickthroughAuthor')
                    logProfilePress(author.did)
                    navigation.navigate('Profile', {name: author.did})
                  }}>
                  <Menu.ItemText>{l`View author profile`}</Menu.ItemText>
                  <Menu.ItemIcon icon={PersonIcon} position="right" />
                </Menu.Item>
              )}
              {children}
            </Menu.Group>
            <Menu.Divider />
            <Menu.Group>
              {reportTargets.length ? (
                reportTargets.map(({subject, parsedSubject}) => {
                  /*
                   * Titled like the report dialog it opens, so the menu and
                   * dialog always agree. Rendered inline because the native
                   * Menu.Group only renders direct Menu.Item children.
                   */
                  const {title} = getReportCopy(parsedSubject)
                  return (
                    <Menu.Item
                      key={subject.uri}
                      label={title}
                      onPress={() => {
                        logAction(
                          'report',
                          'nsid' in parsedSubject
                            ? parsedSubject.nsid
                            : undefined,
                        )
                        reportDialogControl.open({
                          subject,
                          ...(sendFeedback
                            ? {
                                onAfterSubmit: ({
                                  reason,
                                }: {
                                  reason: string | undefined
                                }) =>
                                  sendFeedback(
                                    'app.bsky.feed.defs#interactionUnspecced',
                                    {
                                      type: 'report',
                                      reason,
                                    },
                                  ),
                              }
                            : {}),
                        })
                      }}>
                      <Menu.ItemText>{title}</Menu.ItemText>
                      <Menu.ItemIcon icon={WarningIcon} position="right" />
                    </Menu.Item>
                  )
                })
              ) : (
                <Menu.Item label={labels.report} disabled onPress={() => {}}>
                  <Menu.ItemText>{labels.report}</Menu.ItemText>
                  <Menu.ItemIcon icon={WarningIcon} position="right" />
                </Menu.Item>
              )}
            </Menu.Group>
            {devRecords.length > 0 && (
              <>
                <Menu.Divider />
                <Menu.Group>
                  {devRecords.map(({uri, collection}) => {
                    const copyLabel = getCopyUriLabel(collection)
                    return (
                      <Menu.Item
                        key={uri}
                        testID="atmosphereCardCopyUri"
                        label={copyLabel}
                        onPress={() => {
                          void Clipboard.setStringAsync(uri)
                          Toast.show(l`Copied to clipboard`, {type: 'success'})
                        }}>
                        <Menu.ItemText>{copyLabel}</Menu.ItemText>
                        <Menu.ItemIcon icon={ClipboardIcon} position="right" />
                      </Menu.Item>
                    )
                  })}
                </Menu.Group>
              </>
            )}
          </Menu.Outer>
          {includeSharing && sharing.dialog}
        </AppThemeProvider>
      </Menu.Root>
    </View>
  )
}
