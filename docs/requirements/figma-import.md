# Requirements: Figma component import

Status: rewrite of the import that arrived in Dirac-the-Cobber PR #2.
Code: `lib/figma-importer/src`, `artifacts/api-server/src/routes/figma-import.ts`, `scripts/src/import-figma-library.ts`.
Tests: `lib/figma-importer/src/import.test.ts`, `artifacts/api-server/src/routes/figma-import.test.ts`, `scripts/tests/import-figma-library.test.ts`.
Fixture: `lib/figma-importer/fixtures/sample-file.json`. No test touches Figma, Supabase or any credential.

Each requirement names the function that implements it. A behaviour that is not listed here is not promised.
Classification rules are data in `lib/figma-importer/src/rules.ts`; change the table, not the prose.

## Scope

In scope: read one Figma file, select its components, classify them, build a Librarian manifest, validate it,
and produce rows for the registry tables.

Out of scope (not implemented, not claimed): writing rows to Supabase or Postgres, import status and history
lookups, organization-specific manifests in `/api/librarian/plan`, Google Drive folders, variant-to-axis
mapping, typography tokens, multi-file imports.

## Input

| ID | Requirement | Function |
|----|-------------|----------|
| FI-01 | Accept a raw file key (letters and digits, 6 or more) or a `figma.com` URL of type `file`, `design`, `board` or `proto`. For a branch URL (`/design/:key/branch/:branchKey/...`) use the branch key. Anything else throws. | `parseFigmaFileKey` |
| FI-02 | Read the file with exactly one `GET https://api.figma.com/v1/files/:key`, sending the token as `X-Figma-Token`. An empty token throws before any request. A non-2xx response throws `FigmaApiError` carrying the HTTP status. A body without `document.children` throws. The fetch function is injectable. | `fetchFigmaFile`, `assertFigmaFile` |

## Selecting components

| ID | Requirement | Function |
|----|-------------|----------|
| FI-03 | Walk pages in document order. Each `COMPONENT_SET` is one component. Each `COMPONENT` that is not inside a set is one component. The walk does not descend into components, sets or instances. Record the page name and enclosing frame names as `path`. | `collectComponents` |
| FI-04 | `INSTANCE` nodes are never components. They are counted in `instancesSkipped` only. (PR #2 counted every node with a `componentId`, so every instance became a duplicate component.) | `collectComponents` |
| FI-05 | A set's variants are its `COMPONENT` children. A variant name `A=x, B=y` becomes `{A: "x", B: "y"}`; parts without `=` are ignored. A set takes its size, fills and stroke from its first variant. | `parseVariantName`, `collectComponents` |

## Classifying

All keyword rules match whole lowercase words of the name (split on anything that is not a letter or digit),
so `nav` does not match `canvas`. The first matching rule in table order wins.

| ID | Requirement | Function / table |
|----|-------------|------------------|
| FI-06 | Family: `knowledge-graph` (entity, relation, relationship, node), then `workflow` (task, workflow, step, process), then `tier1` (button, input, card, modal, header, nav, navigation, badge, icon). No match gives `tier1` and marks the component unmapped. | `classifyFamily`, `FAMILY_RULES` |
| FI-07 | Tier: the innermost page or frame whose name contains `Tier 1`..`Tier 4` decides. Otherwise name keywords: primitive/atom 1, molecule/composite 2, organism/section 3, template/page 4. Otherwise 2. | `classifyTier`, `TIER_PATH_PATTERN`, `TIER_RULES` |
| FI-08 | Shape: name keywords first (circle/ellipse/oval to `ellipse`, arrow/edge/connector to `arrow`, container/group to `container`, rounded to `rounded-rect`). Otherwise width/height below 0.6 or above 1.6 is `rectangle`. Otherwise `rounded-rect`. A square is no longer an ellipse. | `classifyShape`, `SHAPE_RULES`, `RECTANGLE_ASPECT` |
| FI-09 | Manifest id is `<prefix>.<shape>.<slug>`. Prefix: tier1 `prim`, knowledge-graph `kg`, workflow `wf`. Slug: name words joined by `-`, at most 40 characters, `unnamed` if empty. | `buildComponentId`, `slugify`, `FAMILY_ID_PREFIX` |
| FI-10 | Default axes: a1 from shape (rectangle and rounded-rect 0, ellipse and container 1, arrow 2), a2 0, a3 2, a4 0, a5 1. Max axes: a2, a3, a5 are 4; arrows have a1 2 and a4 4, other shapes a1 3 and a4 3. | `defaultAxesForShape`, `maxAxesForShape` |
| FI-11 | Ids are unique. The first keeps its id; later duplicates get `-2`, `-3` in document order, each with a warning. | `disambiguateIds`, `mapComponents` |

## Tokens and manifest

| ID | Requirement | Function |
|----|-------------|----------|
| FI-12 | Tokens come from components only, never from arbitrary frames. Per component: the first visible `SOLID` fill as lowercase `#rrggbb` (`color.<id>`), the rounded width if above 0 (`size.<id>`), and the node's `strokeWeight` if it has strokes (`stroke.<id>`). | `extractTokens`, `rgbToHex` |
| FI-13 | Manifest tokens: fixed ink `#000000`, paper `#ffffff`, accent `#0066cc`, tint steps 0.1 to 0.5, aspect 1, ratio 1.25. Palette: distinct colours in document order, at most 5. Widths: distinct, ascending, at most 10. Strokes: distinct, ascending. | `buildManifestTokens` |
| FI-14 | Each manifest component carries id, family, tier, shape, axes, maxAxes, `figmaNodeId`, `fileKey`, `sourceMetadata` (file key, node id, page) and `mappingStatus: "pending-review"`, because keyword inference needs a person to approve it. Manifest version is `1.0.0`. | `buildManifest`, `toManifestComponent` |

## Validation and result

| ID | Requirement | Function |
|----|-------------|----------|
| FI-15 | Errors: empty name, no components, duplicate ids, any axis or max axis that is not an integer 0..4, any axis above its max, a composition slot naming a missing component. Warnings: renamed duplicates, components with no family rule, empty palette, empty width scale. Valid means no errors. | `validateMappings`, `validateManifest`, `checkAxes` |
| FI-16 | One pure function runs FI-03 to FI-15 on a parsed file. The timestamp is passed in, so the same input gives the same output. `organization` is required; `libraryName` defaults to it. The summary reports components, variants, instances skipped, and unmapped component names. | `runImport`, `importFromFigma` |
| FI-17 | Registry rows for `library_registry`, `component_mapping`, `extracted_tokens` and `import_history` are built without a database, with Drizzle field names. Status is `failed` with any error, `partial` with any unmapped component, otherwise `success`. | `toRegistryRows`, `importStatus` |

## Interfaces

| ID | Requirement | Function |
|----|-------------|----------|
| FI-18 | `POST /api/figma/import` with `{ figmaFile, organization, libraryName? }`. The token comes from the server's `FIGMA_ACCESS_TOKEN`, never from the request. Responses: 400 missing field or bad file reference, 503 no token configured, 502 Figma refused, 422 import did not validate (result included), 500 anything else, 200 `{ success, result }`. `GET /api/figma/import/status/:organization` answers 501 until history is stored. The router is not mounted yet. | `handleFigmaImport` |
| FI-19 | CLI `pnpm --filter @workspace/scripts run import:figma -- (--figma-file <key or URL> \| --fixture <path>) --organization <org> [--library-name <name>] [--output <path>] [--rows]`. Paths are relative to `scripts/`. Token only from `FIGMA_ACCESS_TOKEN`. Exit 0 valid, 1 invalid, 2 bad arguments or the import could not run. `--rows` adds the FI-17 rows to the output. | `parseCliArgs` |

## Open decisions

- Mount the import route in `artifacts/api-server/src/routes/index.ts`.
- Who approves `pending-review` components, and where.
- Persisting rows (FI-17) to Supabase, and the Google Drive folder side of the project.
