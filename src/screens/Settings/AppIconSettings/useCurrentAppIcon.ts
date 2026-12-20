import * as DynamicAppIcon from '@bsky.app/expo-dynamic-app-icon'
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query'

import {STALE} from '#/state/queries'
import {createQueryKey} from '#/state/queries/util'
import {type AppIconId} from '#/screens/Settings/AppIconSettings/types'
import {useAppIconSets} from '#/screens/Settings/AppIconSettings/useAppIconSets'

const currentAppIconQueryKeyRoot = 'current-app-icon'
const createCurrentAppIconQueryKey = () =>
  createQueryKey(currentAppIconQueryKeyRoot, {})

function getCurrentAppIcon(): AppIconId {
  return DynamicAppIcon.getAppIcon() ?? 'default_light'
}

export function useCurrentAppIconQuery() {
  return useQuery({
    queryKey: createCurrentAppIconQueryKey(),
    queryFn: getCurrentAppIcon,
    initialData: getCurrentAppIcon,
    staleTime: STALE.INFINITY,
  })
}

export function useSetAppIconMutation() {
  const queryClient = useQueryClient()
  const queryKey = createCurrentAppIconQueryKey()

  return useMutation({
    mutationFn: (id: AppIconId) =>
      id === 'default_light'
        ? DynamicAppIcon.resetAppIconAsync()
        : DynamicAppIcon.setAppIconAsync(id),
    onMutate: async id => {
      await queryClient.cancelQueries({queryKey})
      const previous = queryClient.getQueryData<AppIconId>(queryKey)
      queryClient.setQueryData<AppIconId>(queryKey, id)
      return {previous}
    },
    onError: (_err, _id, context) => {
      queryClient.setQueryData(queryKey, context?.previous)
    },
    onSettled: () => queryClient.invalidateQueries({queryKey}),
  })
}

export function useCurrentAppIcon() {
  const appIconSets = useAppIconSets()
  const {data: currentAppIcon} = useCurrentAppIconQuery()

  return (
    appIconSets.defaults.find(i => i.id === currentAppIcon) ??
    appIconSets.core.find(i => i.id === currentAppIcon) ??
    appIconSets.defaults[0]
  )
}
