import Svg, {Defs, LinearGradient, Path, Stop} from 'react-native-svg'

import {useTheme} from '#/alf'

/**
 * The illustration on the dialog shown when the edit window runs out.
 */
export function Hourglass({size = 80}: {size?: number}) {
  const t = useTheme()
  const isLight = t.name === 'light'
  return (
    <Svg
      width={(size * 53.3793) / 83.4024}
      height={size}
      viewBox="0 0 53.3793 83.4024"
      fill="none">
      <Defs>
        <LinearGradient
          id="glass"
          x1="26.6894"
          y1="0"
          x2="26.6894"
          y2="80"
          gradientUnits="userSpaceOnUse">
          <Stop stopColor={isLight ? '#D9DFE8' : t.palette.contrast_200} />
          <Stop
            offset="1"
            stopColor={isLight ? '#A8CCFF' : t.palette.primary_300}
          />
        </LinearGradient>
        <LinearGradient
          id="sand"
          x1="26.6897"
          y1="49.6553"
          x2="26.6897"
          y2="75.4024"
          gradientUnits="userSpaceOnUse">
          <Stop stopColor="#4291FF" />
          <Stop offset="1" stopColor="#006AFF" />
        </LinearGradient>
      </Defs>
      <Path
        d="M43.7083 0H9.67055C4.85004 0 0.942258 3.90781 0.942291 8.72832C0.942332 14.6207 3.28308 20.2717 7.44961 24.4382L18.4858 35.4745C20.0699 37.0585 20.8619 37.8506 21.1587 38.7639C21.4197 39.5672 21.4197 40.4326 21.1587 41.236C20.8619 42.1493 20.0699 42.9414 18.4858 44.5254L7.44972 55.5615C3.28313 59.7281 0.942354 65.3792 0.942354 71.2717C0.942354 76.0922 4.85015 80 9.67066 80H43.7083C48.5288 80 52.4366 76.0922 52.4366 71.2717C52.4366 65.3792 50.0958 59.7281 45.9293 55.5616L34.8931 44.5254C33.3091 42.9414 32.517 42.1493 32.2203 41.236C31.9592 40.4326 31.9592 39.5672 32.2203 38.7639C32.517 37.8506 33.3091 37.0585 34.8931 35.4745L45.9292 24.4383C50.0958 20.2717 52.4366 14.6206 52.4365 8.72817C52.4365 3.90773 48.5288 0 43.7083 0Z"
        fill="url(#glass)"
      />
      <Path
        d="M12.6261 59.9517L24.0292 53.2247L24.0293 53.2247C24.6375 52.8659 24.9416 52.6865 25.2496 52.5677C26.1763 52.2101 27.203 52.2101 28.1297 52.5677C28.4377 52.6865 28.7418 52.8659 29.3501 53.2248L40.7532 59.9517C44.8594 62.374 47.3793 66.7863 47.3793 71.5537C47.3793 73.6793 45.6562 75.4024 43.5306 75.4024H9.84869C7.72312 75.4024 6 73.6793 6 71.5537C6 66.7863 8.51996 62.374 12.6261 59.9517Z"
        fill="url(#sand)"
      />
    </Svg>
  )
}
