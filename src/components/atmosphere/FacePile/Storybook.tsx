import {View} from 'react-native'

import {atoms as a, useTheme} from '#/alf'
import {FacePile} from '#/components/atmosphere/FacePile'
import {kawaii, welcome} from '#/components/atmosphere/PhotoCard/fixtures'
import {H2, Text} from '#/components/Typography'
import {type app} from '#/lexicons'

const profiles = ['sam', 'jo', 'lee'].map(
  (name, index): app.bsky.actor.defs.ProfileViewBasic => ({
    did: `did:plc:storybook${name}`,
    handle: `${name}.example.com`,
    avatar: index % 2 ? kawaii : welcome,
  }),
)

const examples: {title: string; count: number}[] = [
  {title: 'One face', count: 1},
  {title: 'Two faces', count: 2},
  {title: 'Three faces', count: 3},
  {title: 'Two faces and +2', count: 4},
  {title: 'Two faces and +53', count: 55},
  {title: 'Two faces and +1.2K', count: 1200},
]

/** Every count at the action pill's size and the app row's size. */
export function FacePileStorybook() {
  const t = useTheme()

  return (
    <View style={[a.gap_2xl]}>
      {[
        {title: 'Action pill (22)', size: 22},
        {title: 'App row (24)', size: 24},
      ].map(({title, size}) => (
        <View key={size} style={[a.gap_md]}>
          <H2>{title}</H2>
          {examples.map(({title: label, count}) => (
            <View
              key={label}
              style={[a.flex_row, a.align_center, a.justify_between]}>
              <Text style={[t.atoms.text_contrast_medium]}>{label}</Text>
              <FacePile
                profiles={profiles.slice(0, count)}
                count={count}
                size={size}
              />
            </View>
          ))}
        </View>
      ))}
      <View style={[a.gap_md]}>
        <H2>On a surface</H2>
        <Text style={[t.atoms.text_contrast_medium]}>
          Rings take the surface's color to separate the faces.
        </Text>
        <View
          style={[a.flex_row, a.p_md, a.rounded_md, t.atoms.bg_contrast_100]}>
          <FacePile
            profiles={profiles}
            count={12}
            borderColor={t.atoms.bg_contrast_100.backgroundColor}
          />
        </View>
      </View>
    </View>
  )
}
