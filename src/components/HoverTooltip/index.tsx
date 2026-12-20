/** Hover only exists on web; native renders the children as is. */
export function HoverTooltip({
  children,
}: {
  label: string
  color?: 'default' | 'subtle'
  children: React.ReactNode
}) {
  return children
}
