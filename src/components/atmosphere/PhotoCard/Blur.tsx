/**
 * Native cards use the gradient alone: blurring each cover on native was too
 * costly while scrolling. See `Blur.web.tsx`.
 */
export function PhotoCardBlur(_props: {
  uri: string
  enabled: boolean
  scale: number
}) {
  return null
}
