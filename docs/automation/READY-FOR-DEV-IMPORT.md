# Ready-for-dev import to Supabase

What it does: on a schedule, checks the Figma files you list, finds every frame
or section marked **Ready for dev** in Dev Mode, and imports it (and every
component, variant and frame inside it) into the Librarian registry in Supabase.
Each pass exits when done. Nothing is imported twice: a node is skipped when the
registry already holds it at the file's current version.

## 1. Create the tables in Supabase (once)

Run `supabase/migrations/20261216000000_librarian_registry.sql` in the Supabase
SQL editor (or `supabase db push`). It creates the `librarian` schema with one
table per record type: `sources`, `assets`, `assertions` (the proposed logic),
`relationships`, `definitions`, `rules`, `jobs`, `conflicts`, `history`.
Each row keeps the full record in `data` (JSON), plus plain columns for
filtering. Row level security is on with no policies: only the server writes,
and the public API sees nothing until a read policy is added on purpose.

## 2. Replit secrets

| Secret | Value |
| --- | --- |
| `SUPABASE_DB_URL` | Supabase → Project Settings → Database → connection string (session pooler, with `sslmode=require`) |
| `FIGMA_ACCESS_TOKEN` | Figma personal access token with file read access |
| `READY_FOR_DEV_FILES` | Figma file links or keys to watch, comma or newline separated |
| `FIGMA_REQUESTS_PER_MINUTE` | Optional, default 12 (Figma allows 15 a minute for file reads) |

With `SUPABASE_DB_URL` set, the web app reads and writes the registry in
Supabase too, instead of `docs/wireframe-library/knowledge.json`.

## 3. Copy the existing registry (once)

    pnpm --filter @workspace/api-server run build
    node artifacts/api-server/dist/jobs/copy-knowledge-to-supabase.mjs

It refuses to run if Supabase already holds sources or assets.

## 4. Scheduled Deployment in Replit

- Build command: `pnpm --filter @workspace/api-server run build`
- Run command: `node --enable-source-maps artifacts/api-server/dist/jobs/import-ready-for-dev.mjs`
- Schedule: for example every 30 minutes.

The log shows one line per file: how many nodes are marked, how many were
imported, or why it was skipped. A failed file makes the run exit with code 1
so Replit flags it; the other files are still processed.

## Limits

- Marks are read from the top three levels (page > section > frame). A frame
  marked deeper inside another frame is not seen.
- Each import of a changed file downloads the whole file once.
