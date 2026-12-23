import {type StyleProp, type ViewStyle} from 'react-native'

export type SplashMaskViewProps = {
  /**
   * iOS only. Android draws `backdropColor` alone, to match its system splash.
   */
  source: string
  backdropColor: string
  /**
   * Shown through the hole until it fades out partway through the zoom.
   */
  fillColor: string
  /**
   * iOS only. Vertical offset of the butterfly hole from the centre of the
   * view, in points. Android puts it where the system splash does.
   */
  logoOffsetY: number
  /**
   * iOS only. How long the butterfly takes to appear. On Android it's there
   * from the start.
   */
  introDuration: number
  /**
   * How long the butterfly takes to contract to `contractScale` between the
   * intro and the zoom.
   */
  contractDuration: number
  contractScale: number
  zoomDuration: number
  /**
   * The zoom's progress is raised to this power before scaling in log space.
   * Higher values start slower and end faster.
   */
  zoomExponent: number
  /**
   * Android only. Distance from the bottom of the view to the "Bluesky"
   * logotype. Views can't go on top of the animation there, so the logotype has
   * to be part of it.
   */
  logotypeBottom: number
  /**
   * Starts the animation once the image has loaded and the view has been laid
   * out. Only the first change to true has any effect.
   */
  playing: boolean
  /**
   * iOS only. Fires once, whether or not the image loaded successfully.
   */
  onImageLoad: () => void
  onAnimationStart: () => void
  /**
   * Fires when the hole covers the view, or if the animation is cut short.
   */
  onAnimationEnd: () => void
  style?: StyleProp<ViewStyle>
}
