import {useState} from 'react'
import {ActivityIndicator, Keyboard, View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, native, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {ChevronRight_Stroke2_Corner0_Rounded as ChevronRightIcon} from '#/components/icons/Chevron'
import {Clock_Stroke2_Corner0_Rounded as ClockIcon} from '#/components/icons/Clock'
import {type Props as SVGIconProps} from '#/components/icons/common'
import {MagnifyingGlass_Stroke2_Corner0_Rounded as SearchIcon} from '#/components/icons/MagnifyingGlass'
import {PlusLarge_Stroke2_Corner0_Rounded as PlusIcon} from '#/components/icons/Plus'
import {Trending3_Stroke2_Corner1_Rounded as TrendingIcon} from '#/components/icons/Trending'
import {Pressable} from '#/components/Pressable'
import {H2, Text} from '#/components/Typography'
import {IS_NATIVE} from '#/env'
import {app} from '#/lexicons'
import {getRecentTopics, topicKey, useRecentTopic} from './recentTopics'

export function TopicButton({
  did,
  handle,
  value,
  disabled,
  onSelect,
}: {
  did: string
  handle: string
  value?: string
  disabled: boolean
  onSelect: (value?: string) => void
}) {
  const t = useTheme()
  const {t: l} = useLingui()
  const control = Dialog.useDialogControl()
  const [isOpen, setIsOpen] = useState(false)

  return (
    <>
      <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
        <Text
          numberOfLines={1}
          style={[a.text_sm, a.font_medium, a.flex_shrink]}>
          {handle}
        </Text>
        <ChevronRightIcon
          aria-hidden
          size="xs"
          style={t.atoms.text_contrast_medium}
        />
        <Button
          testID="composerTopicButton"
          label={value ? l`Change topic: ${value}` : l`Add topic`}
          accessibilityHint={l`Opens the topic picker`}
          disabled={disabled}
          variant="ghost"
          color="secondary"
          size="tiny"
          style={[a.flex_shrink_0, a.px_0, a.bg_transparent]}
          hoverStyle={a.bg_transparent}
          onPress={() => {
            if (IS_NATIVE) Keyboard.dismiss()
            control.open()
          }}>
          {({hovered, pressed}) => (
            <ButtonText
              emoji={!!value}
              numberOfLines={1}
              style={[
                a.text_sm,
                a.font_normal,
                a.flex_shrink,
                value ? t.atoms.text : t.atoms.text_contrast_medium,
                (hovered || pressed) && !disabled && t.atoms.text_contrast_high,
              ]}>
              {value ?? l`Add topic`}
            </ButtonText>
          )}
        </Button>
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

  const postCountLabel = (count: number, recent: boolean) => {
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
              web(a.gap_md),
              a.px_lg,
              a.pt_lg,
              a.pb_sm,
              native(t.atoms.bg),
            ]}>
            <H2 style={[a.text_lg, a.font_bold]}>
              <Trans>Add a topic</Trans>
            </H2>
            <TextField.Root
              isInvalid={!validLength}
              style={native({marginTop: 18})}>
              <TextField.Icon icon={SearchIcon} />
              <Dialog.Input
                testID="composerTopicSearchInput"
                label={searchLabel}
                placeholder={searchLabel}
                value={input}
                onChangeText={setInput}
                autoFocus
                autoCapitalize="none"
                autoCorrect={false}
              />
            </TextField.Root>
          </View>
        }>
        {!q && hasRecentTopics && (
          <>
            <TopicSectionHeading icon={ClockIcon} label={l`Recent topics`} />
            {recentTopics.map(recent => (
              <RecentTopicRow
                key={recent}
                value={recent}
                formatRecentCount={count => postCountLabel(count, true)}
                onSelect={onSelect}
              />
            ))}
          </>
        )}
        {!q && visibleTopics.length > 0 && (
          <TopicSectionHeading
            icon={TrendingIcon}
            label={l`Trending topics`}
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
            detail={postCountLabel(topic.postCountWindow, true)}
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
        {value && !q && (
          <Button
            testID="removeComposerTopicButton"
            label={l`Remove topic`}
            variant="ghost"
            color="secondary"
            size="small"
            style={[a.align_start, a.mx_lg, a.mt_md]}
            onPress={() => onSelect()}>
            <ButtonText>
              <Trans>Remove topic</Trans>
            </ButtonText>
          </Button>
        )}
      </Dialog.ScrollableInner>
    </>
  )
}

function TopicSectionHeading({
  icon: Icon,
  label,
  separated = false,
}: {
  icon: React.ComponentType<SVGIconProps>
  label: string
  separated?: boolean
}) {
  const t = useTheme()
  return (
    <View
      style={[
        a.flex_row,
        a.align_center,
        a.gap_2xs,
        a.px_lg,
        a.py_sm,
        separated && a.mt_md,
        a.border_b,
        t.atoms.border_contrast_low,
      ]}>
      <Icon aria-hidden size="xs" style={t.atoms.text_contrast_high} />
      <Text
        emoji
        style={[a.text_xs, t.atoms.text_contrast_high]}
        numberOfLines={1}>
        {label}
      </Text>
    </View>
  )
}

function RecentTopicRow({
  value,
  formatRecentCount,
  onSelect,
}: {
  value: string
  formatRecentCount: (count: number) => string
  onSelect: (value: string) => void
}) {
  const topic = useRecentTopic(value)
  const displayValue = topic?.value ?? value
  return (
    <TopicRow
      value={displayValue}
      detail={topic && formatRecentCount(topic.postCountWindow)}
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
        a.flex_col,
        a.align_start,
        a.gap_2xs,
        a.px_lg,
        a.py_md,
        a.border_b,
        t.atoms.border_contrast_low,
        pressed || hovered ? t.atoms.bg_contrast_50 : t.atoms.bg,
      ]}
      onPress={onPress}>
      <Text emoji style={[a.text_md, a.font_medium]} numberOfLines={1}>
        {value}
      </Text>
      {detail ? (
        <View style={[a.flex_row, a.align_center, a.gap_2xs]}>
          {Icon && (
            <Icon aria-hidden size="2xs" style={t.atoms.text_contrast_low} />
          )}
          <Text
            style={[a.flex_shrink, a.text_xs, t.atoms.text_contrast_low]}
            numberOfLines={1}>
            {detail}
          </Text>
        </View>
      ) : null}
    </Pressable>
  )
}
