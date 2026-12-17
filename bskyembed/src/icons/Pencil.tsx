import {h} from 'preact'

export const Pencil = ({
  size = 14,
  className,
}: {
  size?: number
  className?: string
}) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg">
    <path
      d="M14.293 3.293a4.536 4.536 0 0 1 6.414 6.414L10.66 19.754c-.387.387-.87.66-1.4.79l-.228.048-5.368.894a1 1 0 0 1-1.15-1.15l.894-5.368a3 3 0 0 1 .838-1.628L14.293 3.293ZM5.66 14.753a1 1 0 0 0-.279.544l-.665 3.986 3.987-.664a1 1 0 0 0 .543-.28l7.84-7.84L13.5 6.915l-7.84 7.84ZM19.293 4.708a2.536 2.536 0 0 0-3.586 0l-.793.793L18.5 9.086l.793-.793c.99-.99.99-2.596 0-3.586Z"
      fill="currentColor"
    />
  </svg>
)
