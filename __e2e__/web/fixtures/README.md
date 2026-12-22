# Synthetic HLS fullscreen test video

`fullscreen.m3u8` and `fullscreen-0.mpegts` are original fixtures under the
repository's MIT license. The clip is two seconds of a solid blue image with
no audio. No outside media, people, logos, or other source assets are included.

Regenerate with FFmpeg built with libx264:

```sh
cd __e2e__/web/fixtures
ffmpeg -y -f lavfi -i 'color=c=blue:s=320x180:r=24' -t 2 -an \
  -c:v libx264 -pix_fmt yuv420p -f hls -hls_time 2 -hls_list_size 0 \
  -hls_segment_filename 'fullscreen-%d.ts' fullscreen.m3u8
mv fullscreen-0.ts fullscreen-0.mpegts
# In fullscreen.m3u8, change fullscreen-0.ts to fullscreen-0.mpegts.
```

The segment uses `.mpegts` to distinguish it from TypeScript source.
