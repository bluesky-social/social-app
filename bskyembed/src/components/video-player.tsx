import {canPlayHls, createHlsPlayer, type HlsPlayer} from '@bsky.app/hls'
import {createTsProcessor} from '@bsky.app/hls/ts'
import {app} from '@bsky/sdk/lexicons'
import {h} from 'preact'
import {useEffect, useRef, useState} from 'preact/hooks'

import playIcon from '../../assets/play_filled_corner0_rounded.svg'

export default function VideoPlayer({
  content,
  aspectRatio,
}: {
  content: app.bsky.embed.video.View
  aspectRatio: number
}) {
  const ref = useRef<HTMLVideoElement>(null)
  const player = useRef<HlsPlayer | null>(null)
  const useMse = canPlayHls()
  /*
   * The MSE player has no `src` until playback starts, and Chrome's native
   * controls won't play a video without one, so we show our own play button
   * until then.
   */
  const [started, setStarted] = useState(!useMse)

  useEffect(() => {
    const video = ref.current
    if (!useMse || !video) return

    // Only fetch the playlists until the viewer presses play.
    const p = createHlsPlayer(video, {
      src: content.playlist,
      preload: 'metadata',
      // This component is already its own chunk, so don't load another one.
      loadTsProcessor: () => createTsProcessor,
    })
    player.current = p
    return () => {
      player.current = null
      p.destroy()
    }
  }, [useMse, content.playlist])

  return (
    <div className="w-full relative">
      <video
        ref={ref}
        src={useMse ? undefined : content.playlist}
        poster={content.thumbnail}
        controls={started}
        playsinline
        preload="metadata"
        // @ts-expect-error https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video#loading
        loading="lazy"
        crossorigin="anonymous"
        aria-label={content.alt || undefined}
        onClick={evt => evt.stopPropagation()}
        className="block w-full rounded-xl bg-black"
        style={{aspectRatio: `${aspectRatio} / 1`}}
      />
      {!started && (
        <button
          type="button"
          aria-label="Play video"
          onClick={evt => {
            evt.stopPropagation()
            const video = ref.current
            if (!video || !player.current) return
            player.current.setPreload('auto')
            const play = () => video.play().then(() => setStarted(true))
            /*
             * Call play() inside the click, since Safari won't start an
             * unmuted video outside one. Chrome and Firefox attach the
             * MediaSource by setting src, which aborts that call, so retry
             * once there's a frame (their user activation lasts a few
             * seconds).
             */
            play().catch(() => {
              video.addEventListener(
                'loadeddata',
                () => void play().catch(() => {}),
                {once: true},
              )
            })
          }}
          className="absolute inset-0 flex items-center justify-center rounded-xl">
          <div className="size-24 rounded-full bg-black/50 flex items-center justify-center">
            <img src={playIcon} alt="" className="object-cover size-3/5" />
          </div>
        </button>
      )}
    </div>
  )
}
