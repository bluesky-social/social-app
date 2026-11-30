import {lazy, Suspense} from 'react'

import {
  type CommonNavigatorParams,
  type NativeStackScreenProps,
} from '#/lib/routes/types'
import * as Layout from '#/components/Layout'

const Storybook = lazy(() => import('./Storybook'))

export function StorybookScreen({
  route,
}: NativeStackScreenProps<CommonNavigatorParams, 'Debug'>) {
  return (
    <Layout.Screen testID="storybookScreen">
      <Suspense fallback={null}>
        <Storybook storyId={route.params?.story} />
      </Suspense>
    </Layout.Screen>
  )
}
