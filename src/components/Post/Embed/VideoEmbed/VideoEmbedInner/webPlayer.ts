/** What the web video embed needs from whichever HLS player drives it. */
export type WebPlayer = {
  loop: boolean
  /** undefined when the player can't tell (hls.js). */
  hasAudio: boolean | undefined
  setBufferAhead: (seconds: number) => void
  setSubtitles: (shown: boolean) => void
}
