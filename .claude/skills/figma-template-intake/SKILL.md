---
name: figma-template-intake
description: Register and acquire a Figma template or library for the Librarian, read-only and within the Figma MCP budget. Use when asked to import, add, pull in or scan a Figma file, community kit or library.
---

# Figma template intake

Brings one Figma source into the Librarian as raw, provenance-tagged material.
It does not decide what anything means; `template-learning` does that.

## Inputs

A Figma URL or file key, and the domain if known (`ui` or `flowchart`). If
only a topic is given, use `get_libraries` and `search_design_system` to find
candidate libraries first, and list them for Sami rather than importing all.

## Steps

1. **Parse** the URL (`/design/:key`, `/board/:key`, branch URLs use the
   branch key). FigJam boards are `flowchart` by default.
2. **Session.** `create_session` with the file key and a one-line task
   description. Reuse the id on every Figma call in this task.
3. **Check access cheaply.** `get_metadata` on the page or linked node, not
   the whole file. If access fails, record the source as `inaccessible` or
   `pending-registration` in `docs/wireframe-library/source-catalog.json`
   and stop for that source.
4. **See what it brings.** `get_libraries` for the file, then one batched
   `search_design_system` call for the roles the Librarian is missing
   (`docs/wireframe-library/FIGMA-INTAKE.md` lists current gaps).
5. **Acquire in bulk through the REST worker, not MCP.** Either:
   - add the key to the acquisition queue (dev server running:
     `POST /api/librarian/knowledge/import` with `{url, domain}` for a single
     file; the discovery loop picks up keys in `source-catalog.json`), or
   - run `node scripts/figma-intake.js` for registered sources.
6. **Record** the source in `source-catalog.json` with label, file key,
   status, licence or attribution note, and how it was found. Every
   component stays `unmatched` until reviewed.
7. **Report** to Sami: source, page and component counts, access status,
   and MCP calls used.

## Budget

Figma MCP reads: 200 a day, 15 a minute on this seat. Plan at most ~20 MCP
calls per source. Never screenshot every node; take at most one screenshot per
source for the report. If a call returns a rate limit, stop and report the
retry time.

## Never

- Never write to the source file (`use_figma` is out of scope here).
- Never delete or overwrite catalog entries; add or update status only.
- Never map a component to a manifest role here.
- Never use the retired vocabulary in `scripts/checks/check-terms.sh`.
