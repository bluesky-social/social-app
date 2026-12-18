import {useState} from 'react'
import {type TextLayoutEvent, View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {Span, Text} from '#/components/Typography'

const MULTILINE = [
  'Plain line before\nLine with emoji ',
  '🎉🦋',
  ' here\nPlain line after',
]
const NAME = ['Samuel ', '🦋', ' Newman']

/**
 * Dev-only QA for APP-4338. Compares emoji wrapped in a system-font Span with
 * emoji left to the font's fallback. On iOS, both should match exactly; if the
 * right column has a taller line or a shifted baseline, the emoji fallback in
 * expo-bluesky-swiss-army has stopped working.
 */
export function EmojiFallback() {
  return (
    <View style={[a.gap_xl]}>
      <Case
        testID="body"
        title="Post body (text_md, leading_snug)"
        style={[a.text_md, a.leading_snug]}
        text={MULTILINE}
      />
      <Case
        testID="name"
        title="Display name (text_md, semibold, leading_tight, 1 line)"
        style={[a.text_md, a.font_semi_bold, a.leading_tight]}
        text={NAME}
        numberOfLines={1}
      />
      <Case
        testID="nolh"
        title="No lineHeight (text_md)"
        style={[a.text_md, {lineHeight: undefined}]}
        text={MULTILINE}
      />
    </View>
  )
}

function Case({
  testID,
  title,
  style,
  text,
  numberOfLines,
}: {
  testID: string
  title: string
  style: React.ComponentProps<typeof Text>['style']
  text: string[]
  numberOfLines?: number
}) {
  return (
    <View style={[a.gap_sm]}>
      <Text style={[a.font_bold]}>{title}</Text>
      <View style={[a.flex_row, a.gap_md]}>
        <Measured
          testID={`${testID}-system`}
          label="system font emoji"
          style={style}
          numberOfLines={numberOfLines}>
          {text[0]}
          <Span style={{fontFamily: 'System'}}>{text[1]}</Span>
          {text[2]}
        </Measured>
        <Measured
          testID={`${testID}-fallback`}
          label="font fallback"
          style={style}
          numberOfLines={numberOfLines}>
          {text.join('')}
        </Measured>
      </View>
    </View>
  )
}

function Measured({
  testID,
  label,
  style,
  numberOfLines,
  children,
}: {
  testID: string
  label: string
  style: React.ComponentProps<typeof Text>['style']
  numberOfLines?: number
  children: React.ReactNode
}) {
  const t = useTheme()
  const [lines, setLines] = useState<TextLayoutEvent['nativeEvent']['lines']>(
    [],
  )
  const [height, setHeight] = useState(0)
  return (
    <View style={[a.flex_1, a.gap_xs]}>
      <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>{label}</Text>
      <Text
        testID={testID}
        numberOfLines={numberOfLines}
        style={[style, {backgroundColor: t.palette.primary_100}]}
        onLayout={e => setHeight(e.nativeEvent.layout.height)}
        onTextLayout={e => setLines(e.nativeEvent.lines)}>
        {children}
      </Text>
      <Text testID={`${testID}-metrics`} style={[a.text_2xs]}>
        {`h=${height.toFixed(2)}\n` +
          lines
            .map(
              (l, i) =>
                `L${i} y=${l.y.toFixed(2)} h=${l.height.toFixed(2)} base=${(l.y + l.ascender).toFixed(2)}`,
            )
            .join('\n')}
      </Text>
    </View>
  )
}
