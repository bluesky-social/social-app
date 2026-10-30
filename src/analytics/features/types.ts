/**
 * If a feature is in the beta program, be sure to add a localized description
 * for it via getFeatureDescription().
 */
export enum Features {
  // core flags
  IsBskyTeam = 'is_bsky_team',

  // debug flags
  DebugFeedContext = 'debug_feed_context',

  // feature flags
  ImportContactsOnboardingDisable = 'import_contacts:onboarding:disable',
  ImportContactsSettingsDisable = 'import_contacts:settings:disable',
  LiveNowBetaDisable = 'live_now_beta:disable',
  GroupChatsDisable = 'group_chats:disable',
  ComposerLanguageDetectionEnable = 'composer:language_detection:enable',
  PostGalleryEmbedEnable = 'post_gallery_embed:enable',
  PostAtmosphereEmbedEnable = 'post_atmosphere_embed:enable',
  PostFeedKnownLikersEnable = 'post_feed:known_likers:enable',
  PostThreadKnownLikersEnable = 'post_thread:known_likers:enable',
  FollowSortEnable = 'follow_sort:enable',
  FollowingV2Enable = 'following_v2:enable',
  OnboardingInterestsRequiredEnable = 'onboarding:interests:required:enable',
  AtmosphereScreenEnable = 'atmosphere_screen:enable',
  PostViewCountsEnable = 'post_view_counts:enable',
  PostImageEnable = 'post_image:enable',
  WebListVirtualizationEnable = 'web_list:virtualization:enable',
  PostEditingEnable = 'post_editing:enable',
  PostEditingNuxEnable = 'post_editing:nux:enable',
  WebAppQrCardEnable = 'web_app_qr_card:enable',
  PollsEnable = 'polls:enable',
  /**
   * Provisional private video watch feed feedback. Keep off until the
   * contract is published and receivers are deployed (see
   * src/lib/media/video/feedFeedback.md).
   */
  FeedVideoWatchEnable = 'feed:video_watch:enable',

  // values
  StarterPacksConfig = 'starter_packs:config',
  TrendingDiscoverValues = 'trending_discover:values',
  TrendingExploreTopicsCountValue = 'trending_explore_topics_count:value',

  AATest = 'aa-test',
}
