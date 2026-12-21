import {useState} from 'react'
import {ActivityIndicator, Keyboard, View} from 'react-native'
import {plural} from '@lingui/core/macro'
import {Trans, useLingui} from '@lingui/react/macro'

import {useDebouncedValue} from '#/lib/hooks/useDebouncedValue'
import {topicKey} from '#/lib/strings/topics'
import {useSearchTopicsQuery} from '#/state/queries/search-topics'
import {formatCount} from '#/view/com/util/numeric/format'
import {atoms as a, native, useTheme, web} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import * as Dialog from '#/components/Dialog'
import * as TextField from '#/components/forms/TextField'
import {ArrowCornerDownRight_Stroke2_Corner3_Rounded as ArrowCornerIcon} from '#/components/icons/Arrow'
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
import {getRecentTopics, useRecentTopic} from './recentTopics'

type TopicView = app.bsky.feed.searchTopics.$OutputBody['topics'][number]

export function TopicButton({
  did,
  value,
  disabled,
  onSelect,
}: {
  did: string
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
      <View style={a.flex_row}>
        <Button
          testID="composerTopicButton"
          label={value ? l`Change topic: ${value}` : l`Add topic`}
          accessibilityHint={l`Opens the topic picker`}
          disabled={disabled}
          variant="ghost"
          color="secondary"
          size="tiny"
          style={[a.flex_shrink, a.px_0, a.bg_transparent]}
          hoverStyle={a.bg_transparent}
          onPress={() => {
            if (IS_NATIVE) Keyboard.dismiss()
            control.open()
          }}>
          {({hovered, pressed}) => {
            const interacting = (hovered || pressed) && !disabled
            const color = value
              ? interacting
                ? t.atoms.text_contrast_medium.color
                : t.atoms.text_contrast_high.color
              : interacting
                ? t.atoms.text_contrast_high.color
                : t.palette.contrast_500

            return (
              <View
                style={[a.flex_row, a.align_center, a.gap_2xs, a.flex_shrink]}>
                {value ? (
                  <ArrowCornerIcon
                    aria-hidden
                    width={15}
                    fill={t.atoms.text_contrast_medium.color}
                    style={[a.flex_shrink_0, {transform: [{translateY: -2}]}]}
                  />
                ) : (
                  <PlusSmallIcon
                    aria-hidden
                    size="sm"
                    fill={color}
                    style={[a.flex_shrink_0, {marginRight: -2}]}
                  />
                )}
                <ButtonText
                  numberOfLines={1}
                  style={[
                    a.flex_shrink,
                    a.text_md,
                    a.font_medium,
                    a.leading_snug,
                    {color},
                  ]}>
                  {value ?? l`Add topic`}
                </ButtonText>
              </View>
            )
          }}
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
    : topics.filter(
        topic =>
          topic.postCountWindow > 0 && !recentKeys.has(topicKey(topic.value)),
      )
  const canCreate =
    !!q &&
    validLength &&
    !waiting &&
    !!data &&
    !topics.some(topic => topicKey(topic.value) === topicKey(q))
  const searchLabel = l`Search topics`

  const formatPostCount = ({postCount, postCountWindow}: TopicView) => {
    const recent = postCountWindow > 0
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
            {value && (
              <Button
                testID="removeComposerTopicButton"
                label={l`Remove topic ${value}`}
                color="secondary"
                size="small"
                style={[
                  a.self_start,
                  a.gap_sm,
                  a.pl_md,
                  a.pr_sm,
                  a.py_xs,
                  native(a.mt_lg),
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
            <TopicSectionHeading icon={ClockIcon} label={l`Recent topics`} />
            {recentTopics.map(recent => (
              <RecentTopicRow
                key={recent}
                value={recent}
                formatPostCount={formatPostCount}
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
