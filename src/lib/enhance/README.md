# Enhancer

Posts and profiles as the viewer should see them. Each one comes with:

- the viewer's local changes applied (likes, reposts, follows, mutes, blocks,
  deletes);
- moderation attached;
- actions as methods.

Use it instead of `usePostShadow` / `useProfileShadow` and the
`use*MutationQueue` hooks. Lint blocks new imports of those.

## Reading posts and profiles

**From a query.** This is the preferred way. Pass the enhancer as the query's
`select`:

```tsx
const enhance = useEnhancer()
const {data: profile} = useProfileQuery({did, select: enhance.profile})
const {data: quotes} = usePostQuotesQuery(uri, {select: enhance.paginated.posts})
```

The available functions are `enhance.profile`, `enhance.profiles`,
`enhance.post`, `enhance.posts` and `enhance.paginated.posts`. For any other
response shape, write a `select` that hands the raw entities to these:

```ts
select: data => ({cursor: data.cursor, items: enhance.posts(data.items)})
```

When a like, follow or mute changes, `select` re-runs and returns a new object
for just that entity. Everything else stays identical, so memoized rows don't
re-render.

**From a prop.** If a component is given a raw view, enhance it during render:

```tsx
function Card({profile: raw}: {profile: bsky.profile.AnyProfileView}) {
  const profile = useEnhancer().profile(raw)
}
```

This is reactive, so it replaces `useProfileShadow(raw)` one for one. Where you
can, type the prop as `EnhancedProfile` / `EnhancedPost` and enhance where the
data is queried instead.

## Using them

```tsx
profile.display.name // sanitized, respects moderation
profile.display.handle // sanitized, with a leading @
profile.moderation.ui('avatar')
await profile.follow({logContext: 'ProfileCard'})

post.author // an EnhancedProfile
post.moderation.ui('contentList')
post.like({logContext: 'FeedItem', feedDescriptor})
post.repost({logContext: 'FeedItem'})
```

The actions do the rest: optimistic update, queueing rapid taps, rollback on
error, and analytics. Don't write the change into the query cache yourself.

`enhance.posts` and `enhance.paginated.posts` drop posts the viewer has deleted.
For a single post, check `post.isDeleted`.

## Rules

- **Don't spread or copy an enhanced object.** A copy keeps the data fields but
  loses the methods, `moderation` and `display`. TypeScript knows this: a
  spread isn't typed as `EnhancedPost`.
- **Enhance the objects straight from the query data.** Don't copy or rebuild
  them first. Results are reused per original object, so passing copies makes
  every row re-render on every change.
- **`moderation` throws until moderation options have loaded.** If a `select`
  reads it, only enable the query once `useModerationOpts()` is defined, as
  `usePostFeedQuery` does.

## Placeholders

Every post and profile that any query fetches is kept as a snapshot (the newest
and most complete copy, up to 2000 of each). `usePostQuery`, `useProfileQuery`
and the thread screen show the snapshot while they load. A new query gets this
for free.

For a profile that never goes through a query (e.g. chat members from the convo
agent), call `snapshotProfile(queryClient, profile)` before navigating to it.

## How it works

This section is for maintainers; you don't need it to use the enhancer.

- `src/state/entities` holds one store per QueryClient. Its parts:
  - shadow tables of local changes, keyed by post URI and profile DID;
  - a toggle queue per entity and action;
  - the snapshots.
- **Shadow release rule:** a local change stops applying once data fetched more
  than 10 s after the change arrives (`APPVIEW_LAG_GRACE_MS`). Before that, the
  AppView may not have caught up.
- **Fetch times:** `trackFetchedAt` stamps every object a query creates with
  when its request *started*. Two things follow:
  - This needs `structuralSharing: false`, which
    `src/lib/__tests__/react-query.test.ts` pins.
  - An object derived from fetched data outside a query must call
    `inheritFetchedAt`, or it reads as unknown age.
- **Hand-written cache updates** (`setQueryData`) are stamped with the query's
  last fetch, not "now", so they never look fresher than the server data they
  copied.
- **Reactivity:** a `KeyTracker` records which entities each component's
  enhancer handed out. A write to one of them changes the enhancer's identity,
  which makes TanStack Query re-run `select`.
