# Requirements: Ready-for-dev intake

Status: implemented on branch `claude/project-thread-7fx7sg` (2026-12-16).

## Why

Sami prepares Figma files in Dev Mode and marks the frames and sections that
are ready as **Ready for dev**. The app should take exactly those, instead of
every page of every file it can find. The REST API reports the mark as
`devStatus: { type: "READY_FOR_DEV" }` on FRAME and SECTION nodes
(`@figma/rest-api-spec` 0.47.0, `DevStatusTrait`).

## Requirements

| ID | Requirement | Implemented by |
|---|---|---|
| RD-01 | `ACQUISITION_SCOPE=ready-for-dev` turns on this mode; any other value keeps whole-file download. | `acquisitionScope()` |
| RD-02 | The outline request uses `depth=3` (page > section > frame), one Tier 1 call per file. | `READY_FOR_DEV_DEPTH`, `outline()` |
| RD-03 | Only nodes marked READY_FOR_DEV are queued, outermost first; a marked frame inside a marked section is not downloaded twice. | `readyForDevNodes()` |
| RD-04 | Downloaded nodes are grouped under their page so `inventory()` still sees page > section > frame. | `assembleDocument()` |
| RD-05 | A file with nothing marked is checked again in 6 hours, with the note "Nothing marked Ready for dev yet". | `outline()`, `NOTHING_READY_RECHECK_MS` |
| RD-06 | `ACQUISITION_FILE_KEYS` takes file keys or Dev Mode links, comma or space separated. | `configuredFileKeys()`, `seedConfiguredFiles()` |
| RD-07 | `ACQUISITION_DISCOVERY=off` stops GitHub code search for public files. | `githubDiscoveryEnabled()` |
| RD-08 | Figma request starts are spaced to `FIGMA_REQUESTS_PER_MINUTE` (default 12), under the 15-a-minute Tier 1 limit for Dev and Full seats on an Organization plan. | `startSpacingFor()` |

Tests: `artifacts/api-server/src/lib/acquisition/ready-for-dev.test.ts`,
`discovery.test.ts`. Fixtures only.

## Known limits

- The limit follows the plan that owns the file. Files outside the Trivius
  organization can be limited to a few calls a month.
- A forum report says one marked section came back without `devStatus`. If a
  marked node is missing, check it in Figma, and report it to Figma.
- Learning from the downloaded nodes is the separate TL spec
  (`template-learning.md`).
