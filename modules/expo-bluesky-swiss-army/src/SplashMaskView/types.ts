import {type StyleProp, type ViewStyle} from 'react-native'

export type SplashMaskViewProps = {
  source: string
  backdropColor: string
  /**
   * Vertical offset of the butterfly hole from the centre of the view, in
   * points.
   */
  logoOffsetY: number
  introDuration: number
  zoomDuration: number
  /**
   * Starts the intro and zoom once the image has loaded and the view has been
   * laid out. Only the first change to true has any effect.
   */
  playing: boolean
  /**
   * Fires once, whether or not the image loaded successfully.
   */
  onImageLoad: () => void
  style?: StyleProp<ViewStyle>
}
