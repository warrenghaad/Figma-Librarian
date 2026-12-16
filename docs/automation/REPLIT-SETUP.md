# Making the Replit app work

Checked 2026-12-16 by running the API server outside Replit with Postgres:
typecheck passes, all 59 API tests and 142 librarian tests pass, and the
manifest, catalog and knowledge routes respond. What stops the app from
importing is configuration, plus the fixes in this branch.

## 1. Pull this branch (fixes a broken manifest)

`docs/wireframe-library/manifest.json` was stored in Git LFS. A checkout
without LFS gets a three-line pointer file instead of JSON, and every
Librarian route then fails with `Unexpected token 'v'`. This branch stores it
as a normal file. After pulling, check that the file starts with `{`.

## 2. Replit Secrets (Tools > Secrets)

| Secret | Value |
|---|---|
| `FIGMA_ACCESS_TOKEN` | A personal access token made **from the Dev-seat account** in Figma (Settings > Security > Personal access tokens), with read scope for files. Limits are counted for whoever made the token. |
| `DATABASE_URL` | Set automatically by Replit's PostgreSQL. Then run `pnpm --filter @workspace/db run push` once. |
| `DEFAULT_OBJECT_STORAGE_BUCKET_ID` | Set automatically when App Storage is turned on. Snapshots are stored there. |

## 3. Environment variables (Secrets or `[env]`)

| Variable | Recommended | What it does |
|---|---|---|
| `ACQUISITION_SCOPE` | `ready-for-dev` | Download only frames and sections marked Ready for dev. |
| `ACQUISITION_FILE_KEYS` | your Dev Mode links, comma separated | The files to watch. |
| `ACQUISITION_DISCOVERY` | `off` | Stop searching GitHub for public files. |
| `FIGMA_REQUESTS_PER_MINUTE` | `12` | Stay under Figma's 15 a minute. |

## 4. Run and check

Press Run, then open `/api/librarian/acquisition`. Each file moves from
`discovered` to `downloading` to `ready`. "Nothing marked Ready for dev yet"
means the file was read but has no marked frames or sections; it is checked
again every 6 hours.

Acquisition only runs in development (not in a deployment), as before.
