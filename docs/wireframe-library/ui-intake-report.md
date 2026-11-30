# UI and flowchart intake verification

## Live sources (not fixtures)

| Source | File key | Whole document inventory | Selected structured imports |
| --- | --- | --- | --- |
| OpenSource Textbook Publish UI | ExczpBO9Af1bCymcLZ6D0P | 2 pages, 17 frames, 74 groups, 461 text nodes; no component/set/instance nodes | All 17 frames |
| MUI Material Design library | dpWgseUU58TAk7wAVl55yt | 69 pages, 577 components, 52 sets, 1,090 instances | Button set 47:1114; contained normal 47:140 and hover 513:2282 variants |
| Dialect | 5JebW1QtNsfn9eQ9aPYPJD | 9 pages, 2,696 components, 16 sets, 12,918 instances | Whole-file snapshot and 2,777 candidates available for selection; no selected definitions claimed |
| Visual Logic Primitives | nOEamjKEXw6oXF9Clp8PGD | 1 page, 1 section, 11 shapes, 8 connectors | All 20 source candidates |

Source versions, page IDs, exact counts by Figma type, selections, errors, and evidence references are persisted in `knowledge.json`. Unselected candidates remain in the import preview; all nested source nodes remain in immutable content-addressed snapshots in App Storage. Original catalog files and attachments remain in place.

Tailwind has no registered file key in the original source catalog and was not claimed as a live import.

## Textbook semantics and preview evidence

The entry node 83:426 is My Dashboard, not the import boundary. Page 1 includes reading, book summary, publishing/update controls, categories, account forms, and navigation layouts. Page 2 is empty. These are observed source structures, not implemented behavior.

Cached source PNGs were visually inspected for MUI contained button 47:140 and textbook reading frame 62:65. The latter shows a table of contents, chapter hierarchy, previous/next navigation, and an Update Book control. The MUI set/variants have validated schematic definitions; textbook frames have reusable nested definitions but remain source-backed candidates because image fills and other geometry are unsupported. Neither cached PNGs nor schematic previews are claimed to be interactive Figma-to-React conversions.

## Access and rate limits

The expired/invalid REST token was replaced and full document requests succeeded. During image rendering Figma returned HTTP 429 with a retry time of `2026-11-17T07:16:20.291Z`. Structured intake continued from retained snapshots. Six textbook previews, three MUI previews, and seven flowchart previews were cached before this limit; remaining previews are explicitly unavailable. Retry on a completed import attempts missing previews without altering reviewed interpretations.

## Review verification

The API persisted agent-authored evidence reviews (not represented as human approvals) for `contained action` and `textbook reading`. Semantic lookup returned the corresponding current-source rules. Review history records the action, before/after values, rationale, and timestamp. Corrections, rejection, re-review, related-source proposals, and rule approval are available in the detail panel.

JSON writes are serialized and atomic and checked against `knowledge.schema.json`. The knowledge editor follows the existing development-only manifest editor restriction; it is not a new authenticated production editing service.

## Checks

- Full workspace typecheck passed.
- API tests cover whole-file fetching, selection preview, resume, partial access failures, rate-limited previews, duplicates, variants, source changes, retained missing records, corrections, review history, missing evidence, and bounded semantic lookup.
- Existing librarian and frontend renderer/workspace tests passed.
- Existing manifest/schema/token validation passed.
- Sources view was visually checked through the running app; cached representative source images were inspected separately.
- Semantic review/lookup were exercised against the running API. Browser-interaction states were inspected in code, not through an automated browser click suite.

## Persistence and boundaries

The four knowledge layers are separate arrays in versioned JSON. Semantic purposes are extensible and multi-label; atomic level and visual tier are distinct. Unknown axis/tier assignments are retained until reviewed, rather than assigning a tier from UI complexity. Renderer support is independently validated. Existing graph planning and renderer mappings are unchanged.

Raw documents and PNG evidence use private App Storage objects, served only through the development knowledge API. Source access does not establish redistribution permission; the original source license and attribution still apply. No production deployment was performed.
