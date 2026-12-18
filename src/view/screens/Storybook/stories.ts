import {lazy} from 'react'

export type Story = {
  id: string
  title: string
  component: React.LazyExoticComponent<React.ComponentType>
}

export const STORY_GROUPS: {title: string; stories: Story[]}[] = [
  {
    title: 'Foundations',
    stories: [
      {
        id: 'theming',
        title: 'Theming',
        component: lazy(() => import('./ThemingStory')),
      },
      {
        id: 'typography',
        title: 'Typography',
        component: lazy(() =>
          import('./Typography').then(module => ({default: module.Typography})),
        ),
      },
      {
        id: 'emoji-fallback',
        title: 'Emoji fallback',
        component: lazy(() =>
          import('./EmojiFallback').then(module => ({
            default: module.EmojiFallback,
          })),
        ),
      },
      {
        id: 'spacing',
        title: 'Spacing',
        component: lazy(() =>
          import('./Spacing').then(module => ({default: module.Spacing})),
        ),
      },
      {
        id: 'shadows',
        title: 'Shadows',
        component: lazy(() =>
          import('./Shadows').then(module => ({default: module.Shadows})),
        ),
      },
      {
        id: 'icons',
        title: 'Icons',
        component: lazy(() =>
          import('./Icons').then(module => ({default: module.Icons})),
        ),
      },
      {
        id: 'breakpoints',
        title: 'Breakpoints',
        component: lazy(() =>
          import('./Breakpoints').then(module => ({
            default: module.Breakpoints,
          })),
        ),
      },
    ],
  },
  {
    title: 'Components',
    stories: [
      {
        id: 'buttons',
        title: 'Buttons',
        component: lazy(() =>
          import('./Buttons').then(module => ({default: module.Buttons})),
        ),
      },
      {
        id: 'forms',
        title: 'Forms',
        component: lazy(() =>
          import('./Forms').then(module => ({default: module.Forms})),
        ),
      },
      {
        id: 'links',
        title: 'Links',
        component: lazy(() =>
          import('./Links').then(module => ({default: module.Links})),
        ),
      },
      {
        id: 'profile-badges',
        title: 'Profile badges',
        component: lazy(() =>
          import('./ProfileBadges').then(module => ({
            default: module.ProfileBadges,
          })),
        ),
      },
      {
        id: 'gallery',
        title: 'Gallery',
        component: lazy(() =>
          import('#/components/Gallery/Storybook').then(module => ({
            default: module.GalleryStorybook,
          })),
        ),
      },
    ],
  },
  {
    title: 'Atmosphere',
    stories: [
      {
        id: 'atmosphere-document',
        title: 'Document',
        component: lazy(() =>
          import('#/components/atmosphere/StandardSite/Storybook').then(
            module => ({default: module.DocumentStorybook}),
          ),
        ),
      },
      {
        id: 'atmosphere-publication',
        title: 'Publication',
        component: lazy(() =>
          import('#/components/atmosphere/StandardSite/Storybook').then(
            module => ({default: module.PublicationStorybook}),
          ),
        ),
      },
      {
        id: 'atmosphere-photo-card',
        title: 'Photo card',
        component: lazy(() =>
          import('#/components/atmosphere/PhotoCard/Storybook').then(
            module => ({
              default: module.PhotoCardStorybook,
            }),
          ),
        ),
      },
      {
        id: 'atmosphere-face-pile',
        title: 'Face pile',
        component: lazy(() =>
          import('#/components/atmosphere/FacePile/Storybook').then(module => ({
            default: module.FacePileStorybook,
          })),
        ),
      },
      {
        id: 'atmosphere-dialogs',
        title: 'Dialogs',
        component: lazy(() =>
          import('#/components/atmosphere/Dialogs/Storybook').then(module => ({
            default: module.AtmosphereDialogsStorybook,
          })),
        ),
      },
      {
        id: 'atmosphere-app-listing',
        title: 'App listing',
        component: lazy(() =>
          import('#/components/atmosphere/apps/Storybook').then(module => ({
            default: module.AppListingStorybook,
          })),
        ),
      },
      {
        id: 'atmosphere-featured-app-cards',
        title: 'App cards',
        component: lazy(() =>
          import('#/components/atmosphere/apps/Storybook').then(module => ({
            default: module.AppFeaturedCardStorybook,
          })),
        ),
      },
    ],
  },
  {
    title: 'Overlays & feedback',
    stories: [
      {
        id: 'new-posts-pill',
        title: 'New posts pill',
        component: lazy(() =>
          import('./NewPostsPill').then(module => ({
            default: module.NewPostsPill,
          })),
        ),
      },
      {
        id: 'toasts',
        title: 'Toasts',
        component: lazy(() =>
          import('./Toasts').then(module => ({default: module.Toasts})),
        ),
      },
      {
        id: 'tooltips',
        title: 'Tooltips',
        component: lazy(() =>
          import('./Tooltips').then(module => ({default: module.Tooltips})),
        ),
      },
      {
        id: 'dialogs',
        title: 'Dialogs',
        component: lazy(() =>
          import('./Dialogs').then(module => ({default: module.Dialogs})),
        ),
      },
      {
        id: 'menus',
        title: 'Menus',
        component: lazy(() =>
          import('./Menus').then(module => ({default: module.Menus})),
        ),
      },
      {
        id: 'admonitions',
        title: 'Admonitions',
        component: lazy(() =>
          import('./Admonitions').then(module => ({
            default: module.Admonitions,
          })),
        ),
      },
      {
        id: 'invite-friends',
        title: 'Invite friends',
        component: lazy(() => import('./InviteFriendsStory')),
      },
    ],
  },
  {
    title: 'Screens & patterns',
    stories: [
      {
        id: 'native-splash',
        title: 'Native splash',
        component: lazy(() =>
          import('./Splash').then(module => ({default: module.Splash})),
        ),
      },
      {
        id: 'notifications',
        title: 'Notifications',
        component: lazy(() =>
          import('./Notifications').then(module => ({
            default: module.Notifications,
          })),
        ),
      },
      {
        id: 'poll-card',
        title: 'Poll card',
        component: lazy(() =>
          import('#/features/polls/Storybook').then(module => ({
            default: module.PollCardStorybook,
          })),
        ),
      },
      {
        id: 'post-image',
        title: 'Post image',
        component: lazy(() =>
          import('#/features/postImage/Storybook').then(module => ({
            default: module.PostImageStorybook,
          })),
        ),
      },
      {
        id: 'settings',
        title: 'Settings',
        component: lazy(() =>
          import('./Settings').then(module => ({default: module.Settings})),
        ),
      },
    ],
  },
  {
    title: 'Device & tools',
    stories: [
      {
        id: 'haptics',
        title: 'Haptics',
        component: lazy(() =>
          import('./Haptics').then(module => ({default: module.Haptics})),
        ),
      },
      {
        id: 'share-platforms',
        title: 'Share platforms',
        component: lazy(() =>
          import('./SharePlatforms').then(module => ({
            default: module.SharePlatforms,
          })),
        ),
      },
      {
        id: 'shared-preferences',
        title: 'Shared preferences',
        component: lazy(() =>
          import('#/screens/E2E/SharedPreferencesTesterScreen').then(
            module => ({
              default: module.SharedPreferencesTester,
            }),
          ),
        ),
      },
      {
        id: 'gps-location',
        title: 'GPS location',
        component: lazy(() => import('./LocationStory')),
      },
      {
        id: 'contained-list',
        title: 'Contained list',
        component: lazy(() =>
          import('./ListContained').then(module => ({
            default: module.ListContained,
          })),
        ),
      },
    ],
  },
]

export function findStory(storyId: string | undefined) {
  return STORY_GROUPS.flatMap(group => group.stories).find(
    story => story.id === storyId,
  )
}
