export type ControlsProps = {
  videoRef: React.RefObject<HTMLVideoElement | null>
  setBufferAhead: (seconds: number) => void
  setSubtitles: (shown: boolean) => void
  /** false hides the volume control; undefined when unknown. */
  hasAudio: boolean | undefined
  active: boolean
  setActive: () => void
  focused: boolean
  setFocused: (focused: boolean) => void
  onScreen: boolean
  fullscreenRef: React.RefObject<HTMLDivElement | null>
  hlsLoading: boolean
  hasSubtitleTrack: boolean
  isGif: boolean
  altText?: string
  updateCuePositions: (controlsVisible?: boolean) => void
}
