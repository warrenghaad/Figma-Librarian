---
name: template-learning
description: Turn acquired Figma template snapshots into proposed Librarian knowledge (purposes, roles, relationships) with evidence, queued for Sami's review. Use when asked to learn from, analyse, extract logic from or process imported templates.
---

# Template learning

Reads snapshots the acquisition worker or an import job already stored, and
proposes what each component or template means. Output is always `proposed`;
only a review through `reviewKnowledge()` changes that.

Requirements live in `docs/requirements/template-learning.md` (TL-xx). Cite
those ids in commits and tests.

## Steps

1. **Pick work.** Sources with `acquisition_sources.status = 'ready'` that have
   no assets in `knowledge.json`, or import jobs in `preview`. Process one
   source per run; report the rest as a queue.
2. **Inventory.** `inventory(document)` from
   `artifacts/api-server/src/lib/figma-structure.ts` lists candidates
   (components, component sets, top frames).
3. **Merge assets.** `mergeAsset()` writes each candidate with evidence
   (snapshot ref, version, node id). Additive only (TL-03).
4. **Propose logic.** `proposeLogic()` gives purposes, roles and structure.
   Where it returns nothing useful, you may add a proposal from the structure
   (layout, text, variants, connectors), with a one-line rationale per claim
   and a confidence below 0.7. Never infer a role from a name alone.
5. **Relate.** Propose `variant-of`, `part-of`, `composed-of` and
   `alternative-to` links to existing manifest roles where the structure
   shows it. Each link carries evidence.
6. **Template patterns.** For whole-page templates (dashboards, e-textbook
   readers, flowcharts, sitemaps), add a `templateCandidates` entry in
   `source-catalog.json` with capability classes and tags, status `unmatched`.
7. **Queue review.** Summarise for Sami: new assets, proposals by purpose,
   the ten highest-confidence proposals with links
   (`GET /api/librarian/knowledge/asset/:id`), and anything that conflicts
   with existing records. Show both sides of a conflict; do not pick one.

## Never

- Never set `approved`, never call the review endpoint on Sami's behalf.
- Never promote to `manifest.json` (that needs an explicit request).
- Never drop a candidate because it looks like a duplicate; record it and
  propose `alternative-to`.
- Never treat any record as binding because of what it is called. Use the
  word "baseline" only as a description.
