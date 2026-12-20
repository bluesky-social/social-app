import {Suspense, useLayoutEffect} from 'react'
import {View} from 'react-native'

import {findStory, STORY_GROUPS} from '#/view/screens/Storybook/stories'
import {ThemeMenu} from '#/view/screens/Storybook/ThemeMenu'
import {atoms as a} from '#/alf'
import * as Layout from '#/components/Layout'
import {InlineLinkText} from '#/components/Link'
import {Loader} from '#/components/Loader'
import {H2, Text} from '#/components/Typography'
import {IS_WEB} from '#/env'

export default function Storybook({storyId}: {storyId?: string}) {
  const title = findStory(storyId)?.title ?? 'Storybook'

  return (
    <>
      <Layout.Header.Outer>
        <Layout.Header.BackButton />
        <Layout.Header.Content>
          <Layout.Header.TitleText>{title}</Layout.Header.TitleText>
        </Layout.Header.Content>
        <Layout.Header.Slot>
          <ThemeMenu />
        </Layout.Header.Slot>
      </Layout.Header.Outer>
      <StorybookContent key={storyId ?? 'contents'} storyId={storyId} />
    </>
  )
}

function StorybookContent({storyId}: {storyId?: string}) {
  const story = findStory(storyId)
  const Component = story?.component

  useLayoutEffect(() => {
    if (IS_WEB) {
      window.scrollTo({top: 0, behavior: 'instant'})
    }
  }, [])

  return (
    <Layout.Content
      testID="storybookContent"
      keyboardShouldPersistTaps="handled">
      {story && Component ? (
        <View
          testID="storybookSelectedStory"
          style={[a.p_xl, a.gap_5xl, {paddingBottom: 100}]}>
          <Suspense key={story.id} fallback={<StoryLoading />}>
            <Component />
          </Suspense>
        </View>
      ) : (
        <View testID="storybookContents" style={[a.p_xl, a.gap_xl]}>
          {storyId && (
            <Text>Unknown story “{storyId}”. Choose a story below.</Text>
          )}
          {STORY_GROUPS.map(group => (
            <View key={group.title} style={a.gap_md}>
              <H2>{group.title}</H2>
              <View style={[a.align_start, a.gap_md]}>
                {group.stories.map(item => (
                  <InlineLinkText
                    key={item.id}
                    to={{screen: 'Debug', params: {story: item.id}}}
                    label={item.title}
                    testID={`storybookLink-${item.id}`}
                    style={a.text_md}>
                    {item.title}
                  </InlineLinkText>
                ))}
              </View>
            </View>
          ))}
        </View>
      )}
    </Layout.Content>
  )
}

function StoryLoading() {
  return (
    <View
      style={[a.align_center, a.py_5xl]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading story"
      accessibilityHint="">
      <Loader size="xl" />
    </View>
  )
}
