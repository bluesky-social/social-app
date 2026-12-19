import Svg, {Defs, LinearGradient, Path, Rect, Stop} from 'react-native-svg'

import {type Props as SVGIconProps} from '#/components/icons/common'
import {createSinglePathSVG} from '#/components/icons/TEMPLATE'

/**
 * A plain speech bubble, like Apple's Messages icon. It's our Message icon's
 * bubble without the three dots.
 */
export const MessagesBubble = createSinglePathSVG({
  path: 'M2 12C2 6.477 6.477 2 12 2s10 4.477 10 10-4.477 10-10 10a10 10 0 0 1-4.136-.893l-4.68.876a1 1 0 0 1-1.164-1.184l.931-4.537A10 10 0 0 1 2 12Z',
})

/**
 * Instagram's glyph: a rounded square outline, the lens ring and the flash
 * dot. Drawn here rather than taken from Simple Icons, whose path is much
 * longer for the same shape.
 */
export const InstagramGlyph = createSinglePathSVG({
  path: 'M8 2h8a6 6 0 0 1 6 6v8a6 6 0 0 1-6 6H8a6 6 0 0 1-6-6V8a6 6 0 0 1 6-6Zm0 2a4 4 0 0 0-4 4v8a4 4 0 0 0 4 4h8a4 4 0 0 0 4-4V8a4 4 0 0 0-4-4ZM12 7a5 5 0 1 1 0 10a5 5 0 1 1 0-10Zm0 2a3 3 0 1 0 0 6a3 3 0 1 0 0-6ZM17.5 5.25a1.25 1.25 0 1 1 0 2.5a1.25 1.25 0 1 1 0-2.5Z',
})

/*
 * Logos that aren't a single flat color, so they can't come from the icon
 * generator. They ignore `fill` and draw a square of `width`.
 */

// The path of `#/components/icons/community/Snapchat`
const SNAPCHAT_PATH =
  'M12.206.793c.99 0 4.347.276 5.93 3.821.529 1.193.403 3.219.299 4.847l-.003.06c-.012.18-.022.345-.03.51.075.045.203.09.401.09.3-.016.659-.12 1.033-.301a1 1 0 0 1 .464-.104c.182 0 .359.029.509.09.45.149.734.479.734.838q.022.674-1.213 1.168c-.089.029-.209.075-.344.119-.45.135-1.139.36-1.333.81-.09.224-.061.524.12.868l.015.015c.06.136 1.526 3.475 4.791 4.014.255.044.435.27.42.509a.6.6 0 0 1-.045.225c-.24.569-1.273.988-3.146 1.271-.059.091-.12.375-.164.57-.029.179-.074.36-.134.553-.076.271-.27.405-.555.405h-.03a3 3 0 0 1-.538-.074 6 6 0 0 0-1.273-.135c-.3 0-.599.015-.913.074-.6.104-1.123.464-1.723.884-.853.599-1.826 1.288-3.294 1.288-.06 0-.119-.015-.18-.015h-.149c-1.468 0-2.427-.675-3.279-1.288-.599-.42-1.107-.779-1.707-.884a7 7 0 0 0-.928-.074c-.54 0-.958.089-1.272.149a3 3 0 0 1-.54.074c-.374 0-.523-.224-.583-.42-.061-.192-.09-.389-.135-.567-.046-.181-.105-.494-.166-.57-1.918-.222-2.95-.642-3.189-1.226a.6.6 0 0 1-.055-.225.496.496 0 0 1 .42-.509c3.264-.54 4.73-3.879 4.791-4.02l.016-.029c.18-.345.224-.645.119-.869-.195-.434-.884-.658-1.332-.809a2 2 0 0 1-.346-.119c-1.107-.435-1.257-.93-1.197-1.273.09-.479.674-.793 1.168-.793.146 0 .27.029.383.074.42.194.789.3 1.104.3.234 0 .384-.06.465-.105l-.046-.569c-.098-1.626-.225-3.651.307-4.837C7.392 1.077 10.739.807 11.727.807l.419-.015h.06z'

/**
 * Snapchat's ghost as people know it: white with a black outline.
 */
export function SnapchatGhost({width, style}: SVGIconProps) {
  return (
    // Padded so the outline isn't clipped where the ghost touches the edge
    <Svg
      viewBox="-0.75 -0.75 25.5 25.5"
      width={width}
      height={width}
      style={style}>
      {/* The fill on top hides the inner half of the stroke */}
      <Path
        d={SNAPCHAT_PATH}
        fill="#000000"
        stroke="#000000"
        strokeWidth={1.5}
        strokeLinejoin="round"
      />
      <Path d={SNAPCHAT_PATH} fill="#FFFFFF" />
    </Svg>
  )
}

/**
 * Gmail's gradient "M" from its 2026 redesign, centered in a square.
 */
export function GmailColor({width, style}: SVGIconProps) {
  return (
    <Svg viewBox="0 -81.82 800 800" width={width} height={width} style={style}>
      <Defs>
        <LinearGradient
          id="gmail-right"
          x1="713.64"
          y1="81.82"
          x2="713.64"
          y2="636.36"
          gradientUnits="userSpaceOnUse">
          <Stop offset="0" stopColor="#60D673" />
          <Stop offset="0.17" stopColor="#42C868" />
          <Stop offset="0.39" stopColor="#0EBC5F" />
          <Stop offset="0.62" stopColor="#00A9BB" />
          <Stop offset="0.86" stopColor="#3C90FF" />
          <Stop offset="1" stopColor="#3186FF" />
        </LinearGradient>
        <LinearGradient
          id="gmail-top"
          x1="0"
          y1="91.5"
          x2="800"
          y2="91.5"
          gradientUnits="userSpaceOnUse">
          <Stop offset="0.08" stopColor="#FF63A0" />
          <Stop offset="0.3" stopColor="#FC413D" />
          <Stop offset="0.65" stopColor="#FC413D" />
          <Stop offset="0.72" stopColor="#FC5C30" />
          <Stop offset="0.86" stopColor="#FEB10C" />
          <Stop offset="0.91" stopColor="#FEC700" />
          <Stop offset="0.96" stopColor="#FFDB0F" />
        </LinearGradient>
      </Defs>
      <Path
        fill="url(#gmail-right)"
        d="M627.27 81.82H800V581.82c0 30.12-24.42 54.55-54.55 54.55h-90.91a27.27 27.27 0 0 1-27.27-27.27z"
      />
      <Path
        fill="#FC413D"
        d="M172.73 81.82H0V581.82c0 30.12 24.42 54.55 54.55 54.55h90.91a27.27 27.27 0 0 0 27.27-27.27z"
      />
      <Path
        fill="url(#gmail-top)"
        d="M141.94 20.26C105.42-10.44 50.95-5.72 20.26 30.8-10.44 67.31-5.72 121.78 30.8 152.48l345.81 290.68a36.36 36.36 0 0 0 46.8 0L769.21 152.47c36.51-30.69 41.23-85.16 10.54-121.68C749.05-5.72 694.58-10.44 658.07 20.26L400 237.18z"
      />
    </Svg>
  )
}

/**
 * A white envelope with its folds showing through in blue, like Apple's Mail
 * icon.
 */
export function MailEnvelope({width, style}: SVGIconProps) {
  return (
    <Svg viewBox="0 0 24 24" width={width} height={width} style={style}>
      <Rect x={2} y={5} width={20} height={14} rx={1.6} fill="#FFFFFF" />
      <Path
        d="M2.6 5.6 12 13l9.4-7.4M2.6 18.4l7.1-6.3M21.4 18.4l-7.1-6.3"
        fill="none"
        stroke="#2D8CF7"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  )
}
