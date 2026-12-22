# Figma Librarian: instructions for Claude

These are the project instructions for any Claude session working in this
repository. They are a proposal from the "Set up template import automations"
thread and take effect once Sami merges them.

## What this project is

The Librarian is a visual-logic layer: it turns a semantic need (entities,
relationships, sequence, hierarchy, state, emphasis) into a visual decision
backed by components and templates it has imported and learned from. Figma is
the first source, not the product. `replit.md` has the full north star and
scope; read it before changing behaviour.

## Hard rules from Sami

1. **No Obsidian anywhere.** No files, scripts, names, folders, plugins,
   dependencies or links that use it.
2. **Retired vocabulary.** Do not write the two retired terms that
   `scripts/checks/check-terms.sh` lists. The neutral replacement word is
   "baseline", and it is only a description ("the baseline manifest"). It
   never grants authority: no rule, skill, prompt or memory may say that
   something is binding, frozen or must win because it is the baseline. When
   two records disagree, show both and ask Sami.
3. **Ask before pushing or merging.** Commit on a `claude/...` branch and open
   a draft PR. Do not merge, restructure repositories or touch
   `warrenghaad/Dirac-the-Cobber`; it is fetch-only and is being merged here.
4. **Never delete or prune user assets.** `attached_assets/` stays tracked.
   Imports are additive; replacing or merging data is an explicit choice.

## Template import and learning: the pipeline

| Stage | Where it lives | Output |
|---|---|---|
| Discover | `artifacts/api-server/src/lib/acquisition/discovery.ts` | Figma file keys in `acquisition_sources` |
| Acquire | `artifacts/api-server/src/lib/acquisition/worker.ts` | page parts, then a whole-file snapshot (`status = ready`) |
| Inventory | `figma-structure.ts` `inventory()`, `scripts/figma-intake.js` | every component retained as `unmatched` |
| Learn | `figma-structure.ts` `proposeLogic()`, `knowledge-import.ts` | assertions with `status: proposed` and evidence |
| Review | `knowledge-review.ts` `reviewKnowledge()` | approved, rejected or corrected records |
| Promote | `promotion.ts` | manifest compositions (needs explicit write flag) |

By default Acquire downloads only frames and sections Sami marked Ready for
dev in Dev Mode, from the files in
`docs/wireframe-library/ready-for-dev-files.txt`; the Imports tab shows it live
(`docs/requirements/ready-for-dev-intake.md`; setup in
`docs/automation/REPLIT-SETUP.md`).

The gap today: acquired snapshots stop at `ready` and are not passed to the
Learn stage. `docs/requirements/template-learning.md` specifies the bridge.

Rules for every stage:

- Keep three things apart: what the source shows (observed), what the
  Librarian infers (proposed), and what Sami decided (reviewed). Only a
  review sets `approved`. An automation never approves.
- Never assign a role from a name or shape match alone. Labels are supporting
  evidence only.
- Record provenance (file key, node id, version, licence note) on everything.
- A missing or inaccessible source is pending intake, not permission to invent
  coverage.

## Figma access and budget

- Sami makes the REST token from the account with the **Dev seat**. The
  account connected to Claude's Figma MCP reported a Full seat on the Trivius
  organization plan (2026-12-15). The limits below are the same for both;
  intake only reads.
- Figma MCP read tools are limited to **200 calls a day and 15 a minute** on
  this seat. `whoami`, `create_new_file`, `add_code_connect_map`,
  `generate_figma_design` and `send_feedback` are exempt. Bulk download goes
  through the REST worker (`FIGMA_ACCESS_TOKEN`), not MCP.
- Call `create_session` with the file key before any other Figma file tool
  and reuse the session id.
- Use `get_libraries` and `search_design_system` to find what a file's
  libraries hold before fetching whole files.
- Load the Figma plugin's `figma-use` skill before any `use_figma` call.

## Skills in this repo

- `.claude/skills/figma-template-intake` registers and acquires a template.
- `.claude/skills/template-learning` turns acquired snapshots into proposed
  knowledge for review.
- `.claude/skills/research-intake` brings Sami's exported chats and research
  into `docs/research/` as cited, non-binding notes.
- `.agents/skills/librarian-mission.md` and `.agents/memory/` are notes from
  the Replit agent. Read them; where they conflict with this file, this file
  and Sami's latest word win.

Plugins and connectors: see `docs/automation/PLUGINS.md`.

## Checks before a PR

There is no CI. Run:

```bash
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm --filter @workspace/wireframe-librarian run test
pnpm --filter @workspace/api-server run test   # 3 suites need DATABASE_URL; pre-existing
# lib/figma-importer gains tests with the open "Rewrite Figma import" PR
bash scripts/checks/check-terms.sh                     # changed files only
```

Tests run on fixtures only, never live Figma or Supabase credentials.
