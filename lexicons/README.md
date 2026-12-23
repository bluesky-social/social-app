# Lexicons

Published schemas are fetched with `pnpm lexicons:update`; use a scoped manifest
to exclude `app.bsky.embed.external` (see below). `lexicons.json` pins each
published schema's URI and CID, and `pnpm lexicons:verify` checks the installed
files against it. Do not hand-edit published schemas.

Unpublished schemas, such as the `app.bsky.unspecced` ones, are plain files in
this directory. `lexicons.json` lists them too, but a `directory` resolver
pointing at this directory answers for their NSIDs, so the installer locks them
by `file://` URI and CID instead of fetching them. `pnpm lexicons:generate`
builds them like any other file.

The installer deletes any JSON file here that has no `lexicons.json` entry, so
every new local schema needs one: add its NSID to `lexicons`, and to the
resolver's `include` if no existing pattern covers it, then run
`pnpm lexicons:install`.

## Local extension: `app.bsky.embed.external`

This schema is a copy of `lexicons/app/bsky/embed/external.json` from
[bluesky-social/bsky](https://github.com/bluesky-social/bsky) `main` at
`d92c6fe74100d33b5250f076b767e6bb8cea9026`, which is ahead of the published
schema record (it adds article and gallery `viewer` state, `providerId`,
`view.data`, `knownLikers`/`knownLikerCount`, and
`knownSubscribers`/`knownSubscriberCount`, among others). It is reformatted to
the installer's layout and omits the deprecated article and gallery `likers`
previews, which nothing reads and the appview no longer sends. Its manifest CID
is calculated from this file, not the published record CID. Exclude it from
scoped updates until the published schema includes these fields.

## Unpublished Atmosphere schemas

The `app.bsky.unspecced` namespace is intentionally unpublished (it is a DNS
carveout upstream, and resolving it is a CI violation there), so the installer
cannot fetch it. The `directory` resolver's `include` covers it, so the
installer never tries the network for these NSIDs.
The `getAtmosphere*` schemas are copied from `lexicons/app/bsky/unspecced/` in
bluesky-social/bsky `main` at `d92c6fe74100d33b5250f076b767e6bb8cea9026`,
except `getAtmosphereApps`, which is from `95b1771fc89195d8f537c6580ae648a0354c43c7`
(it adds the `featured` category). Only the schemas the app calls are copied;
`getAtmosphereTimeline` (v1) and `getAtmosphereExploreTab` are intentionally
omitted.

`getAtmosphereRecommendedActivity` also includes the optional per-item
`feedContext` field from [atproto PR 6087](https://github.com/bluesky-social/atproto/pull/6087),
merged at `1537f6b529a86a6596eb6bacd646fdb971277e6f`.

`getAtmosphereApps` also includes the optional app card `overlayColor` field
from [atproto PR 6179](https://github.com/bluesky-social/atproto/pull/6179).

Other `app.bsky.unspecced` schemas are not synced from bsky `main`: some there
lack fields the app uses (such as `recIdStr`) that atproto still adds through
`lexicons-overrides`.

To update one, merge the upstream JSON into the file, keeping the local
additions above, then run `pnpm lexicons:install` to refresh its CID in
`lexicons.json`.

The authenticated Activity timeline (`getAtmosphereTimelineV2`) uses the
session's appview client. Its feed contains activity items, actor groups, and
subject groups, with actor profiles in `relatedViews`. “View all” on an actor
group hydrates the subjects of the group's activities through
`getAtmosphereRecordViews`, 25 at a time. The Apps tab loads the
`getAtmosphereApps` catalog: For you shows curated sections from it, and each
category pill lists that category's apps. The Activity tab's featured apps
carousel requests the `featured` category and opens the Apps tab with “See
more”.

## Exception: `place.stream.badge.defs`

`place.stream.livestream` reaches `place.stream.badge.defs` through
`place.stream.chat.defs`, but `_lexicon.badge.stream.place` has no TXT record,
so the installer cannot resolve it by NSID. It is pinned by AT URI from the
`did:plc` repo that publishes `place.stream.livestream`; its CID matches the copy
in the `did:web:stream.place` repo. Install it with
`pnpm lexicons:install at://did:plc:gqtagsooi75obldmytuow57q/com.atproto.lexicon.schema/place.stream.badge.defs`
when adding or refreshing `place.stream.*` schemas.
