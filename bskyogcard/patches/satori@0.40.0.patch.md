# Empty HarfBuzz glyph runs

Satori 0.40.0 bundles harfbuzzjs 0.10.0 into its published JavaScript. When
shaping a direction control such as U+202A, HarfBuzz can produce zero glyphs.
Its serializer then returns an empty string and `buffer.json()` throws
`SyntaxError: Unexpected end of JSON input`. Starter-pack names created from
native handle formatting can contain these controls, including unmatched ones
when the generated name was truncated.

Return an empty glyph array only when the shaped buffer has zero glyphs. Keep
JSON parsing unchanged for nonempty buffers so malformed output still fails.
This preserves the original text and does not remove bidirectional formatting.
The equivalent change to harfbuzzjs is:

```diff
 json: function () {
+  if (this.getLength() === 0) return [];
   var buf = this.serialize(null, 0, null, "JSON", ["NO_GLYPH_NAMES", "GLYPH_FLAGS"]);
```

The patch covers the ESM and CommonJS main, standalone, and experimental
bundles. The large generated diff comes from the published minified lines,
which also contain embedded WASM. Source maps remain the upstream maps; column
positions after the insertion on the affected line are shifted.

Regenerate using `pnpm patch satori@0.40.0`, insert the guard at the start of the
single `json:function(){` method in each `dist/{index,standalone,experimental}`
`.js` and `.cjs` file, then run `pnpm patch-commit <edit-directory>`.
Run `pnpm test` and `pnpm typecheck` in bskyogcard. Remove this patch when an
upstream release handles empty shaped buffers, retaining the regression tests.
