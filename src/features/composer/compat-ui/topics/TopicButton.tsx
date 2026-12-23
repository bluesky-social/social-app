import {useRef, useState} from 'react'
import {ActivityIndicator, Keyboard, type TextInput, View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {topicKey} from '#/lib/strings/topics'
import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {
  getRecentTopics,
  useRecentTopic,
} from '#/view/com/composer/topics/recentTopics'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, native, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {Clock_Stroke2_Corner0_Rounded as ClockIcon} from '#/components/icons/Clock'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {
  PlusLarge_Stroke2_Corner0_Rounded as PlusIcon,
  PlusSmall_Stroke2_Corner0_Rounded as PlusSmallIcon,
} from '#/components/icons/Plus'
import {TimesLarge_Stroke2_Corner0_Rounded as CloseIcon} from '#/components/icons/TimesLarge'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {Pressable} from '#/components/Pressable'
import {H2, Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {app} from '#/lexicons'

type TopicView = app.bsky.feed.searchTopics.$OutputBody['topics'][number]

export function TopicButton({
  did,
  value,
  trending = false,
  disabled,
  onSelect,
}: {
  did: string
  value?: string
  trending?: boolean
  disabled: boolean
  onSelect: (value?: string) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()
  const [isOpen, setIsOpen] = useState(false)
  const showTopicPhrase = !!value && !trending
  const label = value
    ? trending
      ? l`Change trending topic: ${value}`
      : l`Change topic: ${value}`
    : l`Add topic`

  return (
    <>
      <View style={[a.flex_row, a.align_center, a.gap_xs]}>
        {value && trending && (
          <TrendingIcon
            aria-hidden
            width={15}
            fill={t.palette.primary_500}
            style={a.flex_shrink_0}
          />
        )}
        <Pressable
          testID="composerTopicButton"
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={l`Opens the topic picker`}
          accessibilityState={{disabled}}
          disabled={disabled}
          style={[
            a.flex_row,
            a.align_center,
            a.flex_shrink,
            a.gap_2xs,
            {paddingVertical: 5},
            !disabled && web({cursor: 'pointer'}),
          ]}
          onPress={() => {
            if (IS_NATIVE) Keyboard.dismiss()
            control.open()
          }}>
          {({hovered, pressed}) => {
            const interacting = (hovered || pressed) && !disabled
            const color = value
              ? interacting
                ? t.atoms.text_contrast_high.color
                : t.atoms.text.color
              : interacting
                ? t.atoms.text_contrast_high.color
                : t.palette.contrast_500

            return (
              <>
                {!value && (
                  <PlusSmallIcon
                    aria-hidden
                    size="sm"
                    fill={color}
                    style={[a.flex_shrink_0, {marginRight: -2}]}
                  />
                )}
                <Text
                  numberOfLines={1}
                  style={[
                    a.flex_shrink,
                    a.text_md,
                    value && trending ? a.font_semi_bold : a.font_medium,
                    a.leading_snug,
                    showTopicPhrase ? t.atoms.text_contrast_medium : {color},
                  ]}>
                  {showTopicPhrase ? (
                    <Trans
                      context="Composer topic"
                      comment="Indicates the selected topic for a new post, as in 'in Photography'.">
                      in{' '}
                      <Text
                        style={[
                          a.text_md,
                          a.font_semi_bold,
                          a.leading_snug,
                          {color},
                        ]}>
                        {value}
                      </Text>
                    </Trans>
                  ) : (
                    (value ?? l`Add topic`)
                  )}
                </Text>
              </>
            )
          }}
        </Pressable>
      </View>
      <Dialog.Outer
        control={control}
        testID="composerTopicDialog"
        nativeOptions={{fullHeight: true}}
        onOpen={() => setIsOpen(true)}
        onClose={() => setIsOpen(false)}>
        {isOpen && (
          <TopicPicker
            did={did}
            value={value}
            onSelect={next => control.close(() => onSelect(next))}
          />
        )}
      </Dialog.Outer>
    </>
  )
}

function TopicPicker({
  did,
  value,
  onSelect,
}: {
  did: string
  value?: string
  onSelect: (value?: string) => void
}) {
  const t = useTheme()
  const {t: l, i18n} = useLingui()
  const [input, setInput] = useState('')
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null)
  // oxlint-disable-next-line react/hook-use-state
  const [recentTopics] = useState(() => getRecentTopics(did))
  const hasRecentTopics = recentTopics.length > 0
  const q = input.trim()
  const debounced = useDebouncedValue(q, 250)
  const validLength = !q || app.bsky.feed.post.topic.matches({value: q})
  const waiting = !!q && q !== debounced
  const {data, isPending, isError, refetch} = useSearchTopicsQuery(
    q,
    validLength && !waiting,
  )
  const topics = validLength && !waiting ? (data ?? []) : []
  const recentKeys = new Set(recentTopics.map(topicKey))
  const visibleTopics = q
    ? topics
    : topics.filter(topic => !recentKeys.has(topicKey(topic.value)))
  const canCreate =
    !!q &&
    validLength &&
    !waiting &&
    !!data &&
    !topics.some(topic => topicKey(topic.value) === topicKey(q))
  const searchLabel = l`Search topics`

  const formatPostCount = (
    {postCount, postCountWindow}: TopicView,
    preferRecent = false,
  ) => {
    const recent = preferRecent && postCountWindow > 0
    const count = recent ? postCountWindow : postCount
    const formatted = formatCount(i18n, count)
    return recent
      ? plural(count, {
          one: `${formatted} recent post`,
          other: `${formatted} recent posts`,
        })
      : plural(count, {one: `${formatted} post`, other: `${formatted} posts`})
  }

  return (
    <>
      <Dialog.Handle />
      <Dialog.Close />
      <Dialog.ScrollableInner
        label={l`Add a topic`}
        contentContainerStyle={[a.px_0, web(a.pt_0)]}
        header={
          <View
            style={[
              a.px_lg,
              a.pb_sm,
              native(a.pt_2xs),
              web(a.pt_lg),
              native(t.atoms.bg),
            ]}>
            <H2 style={[a.text_lg, a.font_bold]}>
              <Trans>Add a topic</Trans>
            </H2>
            <TextField.Root isInvalid={!validLength} style={a.mt_md}>
              <TextField.Icon icon={SearchIcon} />
              <Dialog.Input
                testID="composerTopicSearchInput"
                inputRef={inputRef}
                label={searchLabel}
                placeholder={searchLabel}
                value={input}
                onChangeText={setInput}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="done"
              />
              {input.length > 0 && (
                <Pressable
                  testID="clearComposerTopicSearch"
                  accessibilityRole="button"
                  accessibilityLabel={l`Clear search query`}
                  accessibilityHint={undefined}
                  style={[
                    a.z_20,
                    a.align_end,
                    a.justify_center,
                    {width: 44, height: 44},
                  ]}
                  onPress={() => {
                    setInput('')
                    inputRef.current?.focus()
                  }}>
                  <View
                    style={[
                      a.align_center,
                      a.justify_center,
                      a.rounded_full,
                      t.atoms.bg,
                      {width: 26, height: 26},
                    ]}>
                    <CloseIcon
                      aria-hidden
                      size="xs"
                      fill={t.atoms.text_contrast_medium.color}
                    />
                  </View>
                </Pressable>
              )}
            </TextField.Root>
            {value && (
              <Button
                testID="removeComposerTopicButton"
                label={l`Remove topic ${value}`}
                color="secondary"
                size="small"
                style={[
                  a.self_start,
                  a.gap_sm,
                  a.mt_md,
                  a.pl_md,
                  a.pr_sm,
                  a.py_xs,
                  {minHeight: 36, maxWidth: '100%'},
                ]}
                onPress={() => onSelect()}>
                <ButtonText
                  numberOfLines={1}
                  style={[a.flex_shrink, a.text_md, a.font_semi_bold]}>
                  {value}
                </ButtonText>
                <CloseIcon
                  aria-hidden
                  width={14}
                  style={[a.flex_shrink_0, t.atoms.text]}
                />
              </Button>
            )}
          </View>
        }>
        {!q && hasRecentTopics && (
          <>
            <TopicSectionHeading label={l`Recent topics`} />
            {recentTopics.map(recent => (
              <RecentTopicRow
                key={recent}
                value={recent}
                formatPostCount={topic => formatPostCount(topic, true)}
                onSelect={onSelect}
              />
            ))}
          </>
        )}
        {!q && visibleTopics.length > 0 && (
          <TopicSectionHeading
            label={l`Suggested topics`}
            separated={hasRecentTopics}
          />
        )}
        {canCreate && (
          <TopicRow
            value={q}
            detail={l`Create new topic`}
            icon={PlusIcon}
            onPress={() => onSelect(q)}
          />
        )}
        {visibleTopics.map(topic => (
          <TopicRow
            key={topic.value}
            value={topic.value}
            detail={formatPostCount(topic)}
            onPress={() => onSelect(topic.value)}
          />
        ))}
        {!validLength ? (
          <Text accessibilityLiveRegion="polite" style={[a.px_lg, a.py_md]}>
            <Trans>Enter a shorter topic name.</Trans>
          </Text>
        ) : waiting || isPending ? (
          <ActivityIndicator
            accessibilityLabel={l`Loading topics`}
            accessibilityHint={undefined}
            style={a.py_md}
          />
        ) : q && isError ? (
          <View style={[a.align_start, a.gap_sm, a.px_lg, a.py_md]}>
            <Text accessibilityLiveRegion="polite">
              <Trans>Couldn’t load topics.</Trans>
            </Text>
            <Button
              label={l`Try again`}
              color="secondary"
              size="small"
              onPress={() => void refetch()}>
              <ButtonText>
                <Trans>Try again</Trans>
              </ButtonText>
            </Button>
          </View>
        ) : null}
      </Dialog.ScrollableInner>
    </>
  )
}

function TopicSectionHeading({
  label,
  separated = false,
}: {
  label: string
  separated?: boolean
}) {
  const t = useTheme()
  return (
    <Text
      accessibilityRole="header"
      style={[
        a.px_lg,
        a.pt_sm,
        a.pb_xs,
        separated && a.mt_md,
        a.text_sm,
        a.font_medium,
        t.atoms.text_contrast_medium,
      ]}>
      {label}
    </Text>
  )
}

function RecentTopicRow({
  value,
  formatPostCount,
  onSelect,
}: {
  value: string
  formatPostCount: (topic: TopicView) => string
  onSelect: (value: string) => void
}) {
  const topic = useRecentTopic(value)
  const displayValue = topic?.value ?? value
  return (
    <TopicRow
      value={displayValue}
      detail={topic && formatPostCount(topic)}
      icon={ClockIcon}
      onPress={() => onSelect(displayValue)}
    />
  )
}

function TopicRow({
  value,
  detail,
  icon: Icon,
  onPress,
}: {
  value: string
  detail?: string
  icon?: React.ComponentType<SVGIconProps>
  onPress: () => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={detail ? l`${value}, ${detail}` : value}
      accessibilityHint={undefined}
      style={({pressed, hovered}) => [
        a.flex_row,
        a.align_center,
        a.gap_md,
        a.px_lg,
        a.py_sm,
        pressed || hovered ? t.atoms.bg_contrast_50 : t.atoms.bg,
      ]}
      onPress={onPress}>
      <View
        style={[
          a.flex_shrink_0,
          a.align_center,
          a.justify_center,
          a.rounded_full,
          Icon && t.atoms.bg_contrast_50,
          {width: 40, height: 40},
        ]}>
        {Icon && (
          <Icon
            aria-hidden
            size="sm"
            fill={t.atoms.text_contrast_medium.color}
          />
        )}
      </View>
      <View style={[a.flex_1, a.gap_2xs]}>
        <Text
          style={[a.text_md, a.font_semi_bold, a.leading_tight]}
          numberOfLines={1}>
          {value}
        </Text>
        {detail && (
          <Text
            style={[a.text_xs, a.leading_tight, t.atoms.text_contrast_low]}
            numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
    </Pressable>
  )
}
