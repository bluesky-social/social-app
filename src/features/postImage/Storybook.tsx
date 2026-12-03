import {useEffect, useRef, useState} from 'react'
import {View} from 'react-native'
import {Directory, File, Paths} from 'expo-file-system'
import {Image} from 'expo-image'
import {type ModerationOpts} from '@bsky/sdk/moderation'

import {useModerationOpts} from '#/state/preferences/moderation-opts'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {H2, H3, Text} from '#/components/Typography'
import {IS_WEB} from '#/env'
import {captureView, releaseCapturedView} from './capture'
import {StoryImage} from './components/StoryImage'
import {
  IMAGE_HEIGHT,
  IMAGE_WIDTH,
  STORY_HEIGHT,
  STORY_WIDTH,
  type StorySky,
} from './const'
import {
  type Permutation,
  PERMUTATION_GROUPS,
  PERMUTATIONS,
} from './storybookPermutations'
import {canSharePostImage} from './useCanSharePostImage'

const SKIES: StorySky[] = ['day', 'night']

/** Folder in the app's cache where every capture is saved. */
const CAPTURE_FOLDER = 'post-image-storybook'

/*
 * After the story says it's ready, wait as long as the share screen does
 * before its second, final drawing, so late images make it in the same way.
 */
const SETTLE_MS = 1200

/** Size of each capture on this page. */
const THUMB_SCALE = 0.42
/** Size of the story while it's being captured. */
const LIVE_SCALE = 0.5

type Job = {permutation: Permutation; sky: StorySky}

const JOBS: Job[] = PERMUTATIONS.flatMap(permutation =>
  SKIES.map(sky => ({permutation, sky})),
)

function fileName({permutation, sky}: Job) {
  return `${permutation.id}-${sky}.png`
}

/** What's saved for each capture, and in `manifest.json` for agents. */
type Result = {
  id: string
  name: string
  group: string
  sky: StorySky
  /** Whether the share sheet would offer this post at all. */
  canShare: boolean
  file?: string
  error?: string
}

/**
 * Every case the post image has to draw, captured on both skies, one at a
 * time, exactly as the share screen captures them. Each capture is saved as
 * `<cache>/post-image-storybook/<id>-<sky>.png`, plus a `manifest.json`
 * listing them, so the whole set can be pulled off a device and checked
 * without scrolling through this page. The cases live in
 * `storybookPermutations.ts`.
 *
 * To check every case on a device or simulator:
 * 1. Sign in, then open `bluesky://sys/debug?story=post-image`.
 * 2. Wait for "Done" (`postImageStorybookDone`). Don't save source files
 *    meanwhile: Fast Refresh restarts the run and empties the folder.
 * 3. Pull the folder. Android:
 *    `adb exec-out run-as xyz.blueskyweb.app cat <path printed on the page>`
 *    for each file. iOS simulator: it's under
 *    `xcrun simctl get_app_container booted xyz.blueskyweb.app data`, in
 *    `Library/Caches/post-image-storybook`.
 */
export function PostImageStorybook() {
  const t = useTheme()
  const moderationOpts = useModerationOpts()
  const [run, setRun] = useState(0)
  const [jobIndex, setJobIndex] = useState(0)
  const [results, setResults] = useState<Record<string, Result>>({})
  const [folder, setFolder] = useState<Directory | null>(null)
  const job = JOBS[jobIndex] as Job | undefined
  const isDone = !job

  // A fresh, empty folder for each run, so nothing stale is left in it
  useEffect(() => {
    if (IS_WEB) return
    const dir = new Directory(Paths.cache, CAPTURE_FOLDER)
    if (dir.exists) dir.delete()
    dir.create()
    setFolder(dir)
  }, [run])

  useEffect(() => {
    if (!isDone || !folder) return
    const manifest = new File(folder, 'manifest.json')
    if (manifest.exists) manifest.delete()
    manifest.create()
    void manifest.write(JSON.stringify(Object.values(results), null, 2))
  }, [isDone, folder, results])

  const onCaptured = (
    doneJob: Job,
    outcome: {file?: string; error?: string},
  ) => {
    setResults(prev => ({
      ...prev,
      [fileName(doneJob)]: {
        id: doneJob.permutation.id,
        name: doneJob.permutation.name,
        group: doneJob.permutation.group,
        sky: doneJob.sky,
        canShare: moderationOpts
          ? canSharePostImage(doneJob.permutation.post, moderationOpts)
          : false,
        ...outcome,
      },
    }))
    setJobIndex(i => i + 1)
  }

  const restart = () => {
    setFolder(null)
    setResults({})
    setJobIndex(0)
    setRun(r => r + 1)
  }

  if (IS_WEB) {
    return (
      <Text style={[a.text_md]}>
        Sharing a post as an image is only on iOS and Android.
      </Text>
    )
  }

  return (
    <View style={[a.gap_2xl]} testID="postImageStorybook">
      <View style={[a.gap_sm]}>
        <H2>Post image</H2>
        <Text style={[a.text_md, a.leading_snug]}>
          Every case in storybookPermutations.ts, drawn on both skies and
          captured one at a time, the way the share screen does. Captures are
          saved with a manifest.json in:
        </Text>
        <Text
          selectable
          style={[a.text_xs, a.font_semi_bold, t.atoms.text_contrast_medium]}>
          {folder?.uri}
        </Text>
      </View>

      <View style={[a.flex_row, a.align_center, a.gap_md]}>
        <Text
          testID={isDone ? 'postImageStorybookDone' : 'postImageStorybookBusy'}
          style={[a.flex_1, a.text_md, a.font_semi_bold]}>
          {isDone
            ? `Done: ${JOBS.length} captures`
            : `Capturing ${jobIndex + 1} of ${JOBS.length}: ${job.permutation.name} (${job.sky})`}
        </Text>
        <Button
          label="Capture again"
          size="small"
          color="secondary"
          onPress={restart}>
          <ButtonText>Capture again</ButtonText>
        </Button>
      </View>

      {job && folder && (
        <Capturer
          key={`${run}-${jobIndex}`}
          job={job}
          folder={folder}
          onCaptured={outcome => onCaptured(job, outcome)}
        />
      )}

      {PERMUTATION_GROUPS.map(group => (
        <View key={group} style={[a.gap_lg]}>
          <H3>{group}</H3>
          {PERMUTATIONS.filter(p => p.group === group).map(permutation => (
            <PermutationResults
              key={permutation.id}
              permutation={permutation}
              results={results}
              run={run}
              moderationOpts={moderationOpts}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

/**
 * Draws one case, waits for it to be ready, captures it at full size and
 * saves it.
 */
function Capturer({
  job,
  folder,
  onCaptured,
}: {
  job: Job
  folder: Directory
  onCaptured: (outcome: {file?: string; error?: string}) => void
}) {
  const t = useTheme()
  const storyRef = useRef<React.ComponentRef<typeof View>>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const hasCaptured = useRef(false)

  useEffect(() => () => clearTimeout(timer.current), [])

  const capture = async () => {
    if (hasCaptured.current) return
    hasCaptured.current = true
    try {
      const uri = await captureView(storyRef, {
        width: IMAGE_WIDTH,
        height: IMAGE_HEIGHT,
      })
      const saved = new File(folder, fileName(job))
      if (saved.exists) saved.delete()
      await new File(uri).copy(saved)
      releaseCapturedView(uri)
      onCaptured({file: saved.uri})
    } catch (e) {
      onCaptured({error: String(e)})
    }
  }

  return (
    <View
      style={[
        a.overflow_hidden,
        a.rounded_md,
        t.atoms.bg_contrast_25,
        {width: STORY_WIDTH * LIVE_SCALE, height: STORY_HEIGHT * LIVE_SCALE},
      ]}>
      <View
        pointerEvents="none"
        style={{
          // Absolute, so it keeps the story's size and scales about its center
          position: 'absolute',
          top: 0,
          left: 0,
          transform: [
            {translateX: (STORY_WIDTH * LIVE_SCALE - STORY_WIDTH) / 2},
            {translateY: (STORY_HEIGHT * LIVE_SCALE - STORY_HEIGHT) / 2},
            {scale: LIVE_SCALE},
          ],
        }}>
        <StoryImage
          ref={storyRef}
          post={job.permutation.post}
          postNumbering={job.permutation.postNumbering}
          sky={job.sky}
          onReady={() => {
            timer.current = setTimeout(() => void capture(), SETTLE_MS)
          }}
        />
      </View>
    </View>
  )
}

function PermutationResults({
  permutation,
  results,
  run,
  moderationOpts,
}: {
  permutation: Permutation
  results: Record<string, Result>
  /** Which run of captures, since each reuses the same file names. */
  run: number
  moderationOpts: ModerationOpts | undefined
}) {
  const t = useTheme()
  const canShare = moderationOpts
    ? canSharePostImage(permutation.post, moderationOpts)
    : undefined
  return (
    <View style={[a.gap_sm]} testID={`postImageStorybook-${permutation.id}`}>
      <Text style={[a.text_sm, a.font_semi_bold]}>
        {permutation.name}
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {`  ${permutation.id}`}
          {canShare === false ? '  - not shareable' : ''}
        </Text>
      </Text>
      <View style={[a.flex_row, a.gap_sm]}>
        {SKIES.map(sky => {
          const result = results[fileName({permutation, sky})]
          return (
            <View
              key={sky}
              style={[
                a.rounded_sm,
                a.overflow_hidden,
                a.align_center,
                a.justify_center,
                t.atoms.bg_contrast_25,
                {
                  width: STORY_WIDTH * THUMB_SCALE,
                  height: STORY_HEIGHT * THUMB_SCALE,
                },
              ]}>
              {result?.file ? (
                <Image
                  key={`${run}-${result.file}`}
                  source={{uri: result.file}}
                  cachePolicy="none"
                  accessibilityIgnoresInvertColors
                  style={[a.absolute, a.inset_0]}
                />
              ) : (
                <Text style={[a.text_xs, a.p_sm, t.atoms.text_contrast_medium]}>
                  {result?.error ?? `${sky}: waiting`}
                </Text>
              )}
            </View>
          )
        })}
      </View>
    </View>
  )
}
