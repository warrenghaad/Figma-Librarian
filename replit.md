> PRIORITY: Import components from UI kits, graph visualization libraries, IA patterns, database/schema diagrams, and component matrices. Extract visual logic from each. Build the manifest as a connected knowledge graph.

# Project: UI/UX Visual-Intelligence Librarian

A UI/UX librarian that started with Figma. It translates semantic logic into visual logic and builds visualizations: semantic model → communication intent → perceptual obligations → channel allocation → grammar selection/synthesis → build plan → component resolution/creation → construction → semantic/comprehension validation → iteration.

## Origin and approved framing
- The user provided the graphs and workflows first. Those are the starting material.
- The "Tiered Wireframe Library" name and the tier/growth-axis system were designed by the agent, not approved by the user. They are not the project's identity or governing design. The existing tier code, manifest fields, and docs remain in place (do not delete them), but treat them as one agent-originated encoding option, not a requirement.
- Components, manifests, catalogs, Figma files, and tiers are supporting material, not the product.

## Scope
All of the following are in scope:
- Knowledge/property graphs, workflows, flowcharts, UML, database/schema diagrams, information architecture, mind maps
- Data-visualization vocabulary (charts, GeoGebra/Wolfram-style spokes)
- E-textbooks, card stacks, full websites and wireframes
- Storyflow boards, including building from storyflow boards
- Different desktop and web surfaces
- Extensive interactivity and multi-dimensional functionality
- The Librarian runtime agent

## Source acquisition
- Download as many Figma templates as possible. Intake does not wait for the user to supply file URLs; discover and acquire sources proactively.
- Acquire from multiple sources in parallel, each downloading different parts, coordinated through a queue (respect per-source rate limits, resume, and retry rather than drop work).
- Never delete or prune user assets.
- Implemented as a continuous queue in the API server (development only): GitHub code search plus project seeds discover Figma file keys; 3 workers download a file's page list, then each page as a separate part, and assemble a whole-file snapshot in App Storage. State lives in Postgres (`acquisition_*` tables). Status: `GET /api/librarian/acquisition`; pause/resume: `POST /api/librarian/acquisition/{pause|resume}`. Env knobs: `ACQUISITION_WORKERS`, `FIGMA_CONCURRENCY`, `ACQUISITION_AUTOSTART=off`. Default is Ready-for-dev only, from `docs/wireframe-library/ready-for-dev-files.txt`; GitHub discovery is off unless `ACQUISITION_DISCOVERY=on`; Imports tab shows progress (see docs/automation/REPLIT-SETUP.md).
- Acquired snapshots are not yet turned into reviewed knowledge entries; that semantic step is separate.

## Git
- `origin` = GitHub `warrenghaad/Figma-Librarian` (`main`). This project is the primary repo.
- `dirac` (`warrenghaad/Dirac-the-Cobber`) is fetch-only; its branches were merged here. The FigJam workflow workbench from Dirac lives in `workflow_system/`.
- `attached_assets/*` is un-ignored in `.gitignore` so user source assets stay tracked.

## Structure
- `docs/wireframe-library/SPEC.md` — design-logic spec (includes the agent-originated tier/axis encoding). v0.2.0
- `docs/wireframe-library/manifest.json` (+ `manifest.schema.json`) — machine-readable component manifest for LLM consumption; `figmaNodeId: null` means the React reference render is source of truth.
- `docs/wireframe-library/knowledge.json` (+ schema) — imported source knowledge layers and reviews.
- `artifacts/mockup-sandbox/src/components/mockups/wireframe-library/` — React reference sheets rendered on the canvas.

## North star
This project is the **visual-logic inference layer between an LLM that understands a user's need and the visual language the user wants to communicate**.

The LLM should extract and reason about the user's semantic need — entities, relationships, sequence, hierarchy, ownership, state, and emphasis — without inventing visual implementation details. The Librarian then maps that structure onto a broad, composable visual vocabulary covering every surface listed in Scope.

The manifest is a remixable vocabulary, not a catalog tied to one Figma file or one diagram style. Components may come from any readable Figma source, the React reference set, or future libraries. What matters is whether a component provides the right visual role and can be composed, parameterized, validated, rendered, and shared consistently. Figma intake must never narrow the Librarian's inference space or make source provenance more important than semantic fit.

## User preferences
- User has full dev-org Figma privileges; Figma MCP is configured.
- Organization is meaning-first (semantic concept ↔ relationship ↔ visual encoding ↔ component/template); provenance is secondary.
