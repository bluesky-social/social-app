import {useState} from 'react'
import {View} from 'react-native'
import {type Client} from '@atproto/lex'

import {useLanguagePrefs} from '#/state/preferences/languages'
import {
  loadDraftMedia,
  useDeleteDraftMutation,
  useDraftsQuery,
} from '#/view/com/composer/drafts/state/queries'
import {type DraftSummary} from '#/view/com/composer/drafts/state/schema'
import {
  type TesterSession,
  type useTesterSession,
} from '#/screens/DebugComposer/useTesterSession'
import {atoms as a, useTheme} from '#/alf'
import {Button, ButtonText} from '#/components/Button'
import {Loader} from '#/components/Loader'
import {Text} from '#/components/Typography'
import {draftToInitialState} from '#/features/composer/adapters'
import {createDraftSaver} from '#/features/composer/drafts/createDraftSaver'
import {type DraftSaveResult} from '#/features/composer/drafts/types'
import {useThreadState} from '#/features/composer/hooks'

/** How many of the account's drafts the tester lists. */
const LISTED_DRAFTS = 10

/**
 * Save the session as a draft, and open or delete the account's drafts. Mount
 * it keyed by session: each session gets its own saver, created before any
 * edit so it owns an opened draft's media.
 */
export function DraftControls({
  session,
  client,
  applyScenario,
}: {
  session: TesterSession
  /** The account's AppView client, which serves drafts. */
  client: Client
  applyScenario: ReturnType<typeof useTesterSession>['applyScenario']
}) {
  const t = useTheme()
  const state = useThreadState()
  const {primaryLanguage} = useLanguagePrefs()
  const [saver] = useState(() =>
    createDraftSaver({
      store: session.store,
      client,
      defaultLanguages: [primaryLanguage],
    }),
  )
  const [isSaving, setIsSaving] = useState(false)
  const [result, setResult] = useState<DraftSaveResult | undefined>()
  const drafts = useDraftsQuery()
  const {mutate: deleteDraft, isPending: isDeleting} = useDeleteDraftMutation()
  const listed = (drafts.data?.pages.flatMap(page => page.drafts) ?? []).slice(
    0,
    LISTED_DRAFTS,
  )

  const save = async () => {
    setIsSaving(true)
    const saved = await saver.save()
    setResult(saved)
    setIsSaving(false)
    if (saved.ok) void drafts.refetch()
  }

  const open = (summary: DraftSummary) => {
    void applyScenario('saved-draft', async () => {
      const {loadedMedia} = await loadDraftMedia(summary.draft)
      return draftToInitialState({
        draftId: summary.id,
        draft: summary.draft,
        loadedMedia,
      })
    })
  }

  return (
    <View style={[a.gap_sm]} testID="debugComposer-drafts">
      <View style={[a.flex_row, a.align_center, a.flex_wrap, a.gap_sm]}>
        <Text style={[a.text_md, a.font_bold]}>Drafts</Text>
        <Button
          label="Save the session as a draft"
          testID="debugComposer-drafts-save"
          size="small"
          color="primary"
          disabled={isSaving}
          onPress={() => void save()}>
          <ButtonText>
            {state.draftId ? 'Save draft' : 'Save new draft'}
          </ButtonText>
        </Button>
        {isSaving && <Loader size="xs" />}
        <Text
          selectable
          testID="debugComposer-drafts-status"
          style={[a.text_xs, t.atoms.text_contrast_medium]}>
          {[
            `draft ${state.draftId ?? 'none'}`,
            state.isDirty ? 'dirty' : 'clean',
            result &&
              (result.ok
                ? `saved ${result.draftId}`
                : `failed ${result.error.code}${result.error.postIndex === undefined ? '' : ` (post ${result.error.postIndex + 1})`}`),
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
      </View>
      {drafts.isLoading ? (
        <Loader size="xs" />
      ) : listed.length === 0 ? (
        <Text style={[a.text_xs, t.atoms.text_contrast_medium]}>
          No drafts on this account.
        </Text>
      ) : (
        listed.map(summary => {
          const isOpen = summary.id === state.draftId
          return (
            <View
              key={summary.id}
              style={[a.flex_row, a.align_center, a.gap_sm]}
              testID={`debugComposer-draft-${summary.id}`}>
              <Text emoji numberOfLines={1} style={[a.flex_1, a.text_sm]}>
                {[
                  isOpen ? '(open)' : undefined,
                  `${summary.meta.postCount} post(s)`,
                  summary.meta.hasMissingMedia ? 'missing media' : undefined,
                  summary.posts[0]?.text || '(no text)',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
              <Button
                label={`Open draft ${summary.id}`}
                testID={`debugComposer-draft-${summary.id}-open`}
                size="small"
                color="secondary"
                onPress={() => open(summary)}>
                <ButtonText>Open</ButtonText>
              </Button>
              <Button
                label={`Delete draft ${summary.id}`}
                testID={`debugComposer-draft-${summary.id}-delete`}
                size="small"
                color="negative_subtle"
                /*
                 * Deleting removes the draft's local media, which the open
                 * session still uses, and leaves the session updating a draft
                 * that no longer exists.
                 */
                disabled={isDeleting || isOpen}
                onPress={() =>
                  deleteDraft({draftId: summary.id, draft: summary.draft})
                }>
                <ButtonText>Delete</ButtonText>
              </Button>
            </View>
          )
        })
      )}
    </View>
  )
}
