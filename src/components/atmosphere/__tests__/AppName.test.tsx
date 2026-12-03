import {PixelRatio} from 'react-native'
import {render, screen} from '@testing-library/react-native'

import {AppName as AppNameText} from '#/components/atmosphere/AppName'
import {type Props, sizes} from '#/components/icons/common'
import {Streamplace} from '#/components/icons/community/Streamplace'

const mockIcon = jest.fn((_props: Props) => null)

jest.mock('#/alf', () => ({
  atoms: {
    text_xs: {fontSize: 10},
    text_sm: {fontSize: 12},
    font_semi_bold: {},
  },
  useAlf: () => ({fonts: {scaleMultiplier: 1.5}}),
  useTheme: () => ({atoms: {text_contrast_medium: {color: '#111111'}}}),
}))
jest.mock('#/alf/util/dimensions', () => ({
  useNativeFontScale: () => 2,
}))
jest.mock('#/components/icons/community/Streamplace', () => ({
  Streamplace: (props: Props) => mockIcon(props),
}))
jest.mock('#/components/Typography', () => ({
  Text: jest.requireActual<typeof import('react-native')>('react-native').Text,
}))

beforeEach(() => {
  jest.clearAllMocks()
})

it.each([undefined, false])(
  'keeps the icon and name scaling in sync with allowFontScaling=%s',
  allowFontScaling => {
    render(
      <AppNameText
        app={{name: 'Streamplace', Icon: Streamplace}}
        size="xs"
        allowFontScaling={allowFontScaling}>
        Streamplace
      </AppNameText>,
    )

    const scaleMultiplier = (allowFontScaling === false ? 1 : 3) * (10 / 12)
    expect(screen.getByText(/Streamplace/)).toHaveProp(
      'allowFontScaling',
      allowFontScaling !== false,
    )
    expect(mockIcon.mock.calls[0][0]).toMatchObject({
      width: PixelRatio.roundToNearestPixel(sizes.xs * scaleMultiplier),
      style: {
        transform: [{translateY: 1.5 * scaleMultiplier}],
      },
    })
  },
)
