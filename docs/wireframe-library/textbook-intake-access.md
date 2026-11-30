# OpenSource Textbook intake access

Status: REST access restored; whole-document snapshot and all 17 screen frames imported. See `ui-intake-report.md` for current coverage and rendering limitations. The earlier access failures below are historical.

## Required source

- URL: https://www.figma.com/design/ExczpBO9Af1bCymcLZ6D0P/OpenSource-Textbook-Publish-UI--Community-?node-id=83-426&m=dev
- File key: `ExczpBO9Af1bCymcLZ6D0P`
- Entry node: `83:426` (not the import boundary).
- User identifies this source as an etextbook reader series.

## Verified access inspection

The connected Figma MCP returned both top-level pages and metadata for both page subtrees:

- `0:1` — Page 1, populated.
- `202:2` — Page 2, empty in the returned metadata.

Observed Page 1 structures include:

- `62:65` — Read Book as signed in user: chapter text, table of contents, previous/next controls, book details and an Update Book control.
- `64:214` — Update Book as the Author.
- `48:444` — Book Summary: summary, contributors, View Online and Update Book labels.
- `33:19` — Categories Page.
- `38:112` — Login Page.
- `132:9` — Template: shared navigation/search/header/footer structure.

These are source metadata observations, not verified interaction implementations or approved semantic mappings. No component/set/variant coverage totals are claimed from this inspection. Metadata alone does not establish full layout, styling, bindings or executable renderer support.

## Blocking access limitation

The existing intake's REST credential returned HTTP 403 with the response
`{"status":403,"err":"Token expired"}` for both the textbook file and the registered MUI file (`dpWgseUU58TAk7wAVl55yt`).

The connected Figma integration works for MCP inspection, but its API route also fronts the hosted MCP endpoint, not `api.figma.com`. It cannot substitute directly for the existing REST intake credential.

Renew `FIGMA_ACCESS_TOKEN` through the workspace's secure secrets flow before validating full REST document intake. Do not label the textbook source inaccessible: MCP access was successful. Do not substitute a fixture or another kit for this required source.

After the secret was replaced, a fresh REST request for the textbook file returned HTTP 403 with `{"status":403,"err":"Invalid token"}`. Full REST intake remains blocked; the earlier successful MCP inspection is unaffected.

No original attachment, manifest mapping, catalog record or application code was changed by this inspection.
