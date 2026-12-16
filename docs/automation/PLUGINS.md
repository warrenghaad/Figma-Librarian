# Plugins, connectors and automations for template import

Proposal, 2026-12-15. Nothing here is installed by this file.

## Plugins (Claude Code)

| Plugin | Why | Status |
|---|---|---|
| Figma (official) | Ships `figma-use`, `figma-use-figjam`, `figma-generate-library`, `figma-code-connect`, `figma-design-to-code` skills that the MCP tools require. | Already on Sami's account; keep. |
| Design (`design:design-system`, `design:design-critique`) | Auditing imported kits for naming and token gaps before learning. | Already on Sami's account; optional. |
| Supabase agent skills (`npx skills add supabase/agent-skills`) | The registry and acquisition tables live in Postgres/Supabase; gives schema and migration guidance. | Proposed. |
| Repo skills in `.claude/skills/` | `figma-template-intake`, `template-learning`, `research-intake`. | In this PR. |

Not proposed: anything barred by hard rule 1 in `CLAUDE.md`, or third-party
Figma import plugins such as Builder.io (need manual clicks, so they cannot
run unattended).

## Figma-side skills and plugins

Figma's own skill index (`skill://index.json`) already offers custom skills
on this account: `create-anatomy`, `spec-notes`, `design-critique`,
`better-interface`. `create-anatomy` is the closest to learning: it annotates
a component's internal parts. A Librarian custom skill could do the same
read-only analysis inside Figma, but it would use the same 200-a-day MCP
budget, so it is a later step.

Figma generative plugins (`create_generative_plugin`) are not needed for
import; they write to the canvas.

## Connectors

| Connector | Use | Checked 2026-12-15 |
|---|---|---|
| Figma MCP | Reads, library search, sessions | Works. Full seat, admin, Trivius org plan. |
| Google Drive | Research docs and exports | Works; found Claude research reports (e.g. `Figma_and_React_UI_automation.md`). |
| Supabase | Registry tables | Connected; not exercised here. |
| Notion | Possible research notes | Blocked in this session by an automatic permission check; not tested. |
| GitHub | This repo | Works. |

What Claude cannot reach: Sami's claude.ai chat history and Research runs.
No tool lists or searches them. Published artifacts can be listed, but none
exist about this topic. To use that material, export or paste it and run the
`research-intake` skill.

## Automations

1. **Server loop (exists):** discovery plus acquisition in
   `artifacts/api-server/src/lib/acquisition/`.
2. **Learning step (proposed):** TL-01 to TL-12 in
   `docs/requirements/template-learning.md`.
3. **Weekly Claude session (proposed):** a scheduled trigger that runs
   `template-learning` on the newest `ready` sources and posts the review
   summary. Created only after Sami approves; it would run in a cloud
   environment with this repo and the Figma connector.
