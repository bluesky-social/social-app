## @bsky.app/video-compressor Patch

### Android: report display-oriented dimensions from `probe()`

`MediaMetadataRetriever` returns the coded width/height and reports rotation
separately. A portrait phone video is usually coded 1920x1080 with a 90/270
rotation, so `probe()` reported it as landscape and the composer published an
inverted `aspectRatio` for share-intent and restored-draft videos (APP-3756).

The patch swaps width/height when `rotation % 180 != 0`, matching what the iOS
prober already returns. `rotation` is still reported as-is.

**TODO: Remove once the fix ships upstream and the package is bumped.**
