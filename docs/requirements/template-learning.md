# Requirements: template import and learning automation

Status: proposal (2026-12-15). Nothing here is built yet unless the
"Implemented by" column names an existing function.

## Scope

Connect the acquisition queue (which already downloads Figma files) to the
knowledge store (which already holds proposed and reviewed logic), so every
acquired template is inventoried and gets proposed meaning, ready for review.

## Out of scope

- Approving anything automatically.
- Writing to Figma files.
- Promoting records into `manifest.json`.
- Changing the repository layout while the Dirac merge is under review.

## Requirements

| ID | Requirement | Implemented by |
|---|---|---|
| TL-01 | A source whose acquisition status is `ready` is offered to the learning step exactly once per Figma version. | to build: `learnReadySources()` in `acquisition/learn.ts` |
| TL-02 | The learning step reads the stored whole-file snapshot (`snapshot_ref`), never Figma, so it costs no API calls. | to build, reusing `readEvidence()` |
| TL-03 | Each inventoried candidate is merged into `knowledge.json` with evidence (snapshot ref, version, node id). Merging is additive: no existing asset, assertion or review is removed or overwritten. | `inventory()`, `mergeAsset()` in `figma-structure.ts` |
| TL-04 | Each new asset gets one assertion from `proposeLogic()` with `status: proposed`. | `proposeLogic()` |
| TL-05 | No automated path sets `approved`. Approval only comes from `reviewKnowledge()` with a human-supplied note. | `reviewKnowledge()`; test to add |
| TL-06 | A role is never assigned from a node name alone; names and labels are supporting evidence. | `proposeLogic()`; test to add |
| TL-07 | Whole-page templates (dashboard, reader, flowchart, sitemap, schema diagram) become `templateCandidates` with capability classes, status `unmatched`. | to build: `proposeTemplateCandidate()` |
| TL-08 | The learning step writes a run summary (sources processed, assets added, proposals by purpose, conflicts) to the log and to `GET /api/librarian/acquisition`. | to build |
| TL-09 | Learning can be paused with the existing acquisition pause flag and is off in production, like acquisition. | `acquisitionEnabled()`, `setAcquisitionPaused()` |
| TL-10 | Records that disagree (two proposals for one asset, or a proposal that contradicts a review) are both kept and flagged `needs-review`. Neither wins by name or label. | to build |
| TL-11 | Every source carries a licence or attribution note before any asset from it is promoted. | `source-catalog.json` `permissions`/`attribution`; check to add in `promotion.ts` |
| TL-12 | Tests use a fixture snapshot JSON only, never live Figma or database credentials, and cite TL ids. | to build: `acquisition/learn.test.ts` |

## Open decisions for Sami

1. Run learning inside the API server loop (like acquisition) or as a
   scheduled Claude session that uses the `template-learning` skill? The
   proposal is the server loop for inventory and `proposeLogic()`, plus a
   weekly Claude session that writes richer proposals and the review summary.
2. Which template families come first? Suggested: e-textbook readers,
   graph and schema diagrams, dashboards (matches the libraries already in the
   Trivius org: Graph Visualization UI Kit, Research Visualisation Dashboard,
   Dreams LMS).
3. Should `Graph Visualization UI Kit` move from `local-only` to an
   accessible source now that it appears as a Trivius organization library?
