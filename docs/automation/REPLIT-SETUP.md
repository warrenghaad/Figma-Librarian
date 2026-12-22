# Making the Replit app work

## What you set: one Secret

Only the Figma token is a secret. Everything else now has a sensible default
in the code, so there is nothing else to configure.

1. In Figma, sign in with the account that has your **Dev seat**, then go to
   Settings > Security > Personal access tokens and make a token with read
   access to files. Copy it right away; Figma shows it once.
2. In Replit open **Tools > Secrets** (in the left sidebar it is the padlock).
   Make sure you are on the **App** secrets list, not Account secrets.
   Choose **New Secret**, key `FIGMA_ACCESS_TOKEN`, paste the value, then
   **Add Secret**.
3. Stop and start the **API Server** (or press Run again). A running server
   does not pick up a new secret.
4. Open the app's **Imports** tab. The first check, "Figma token", turns green
   when the server can see the token.

### If the secret seems to vanish

- **Two separate lists.** Secrets added in the workspace are for Run. A
  published or scheduled deployment has its own list under **Publishing >
  Adjust settings**. Add the token there too if you use a deployment.
- **Bulk edit replaces everything.** Editing secrets as JSON or `.env`
  overwrites the whole list. Add the token with **New Secret** instead.
- **The name must match exactly:** `FIGMA_ACCESS_TOKEN`, no spaces.
- **Account secrets must be linked.** An account secret only reaches this app
  after **Link Account Secrets > Link to this App**.
- The Imports tab never shows the token itself, only whether the server sees it.

## Which files are watched

`docs/wireframe-library/ready-for-dev-files.txt`, one Figma link per line.
Edit it on GitHub or in Replit, then restart the API Server. The
`READY_FOR_DEV_FILES` setting still works and is added to the list.

## Watching it load

Open the **Imports** tab. Each file is a card with a progress bar; open
"Show parts" to see each Ready-for-dev frame or section tick from queued to
downloading to done. It refreshes every 2 seconds while something is loading.
"Nothing marked Ready for dev yet" means the file was read but has no marked
frames or sections; it is checked again every 6 hours.

## Optional overrides

| Setting | Default | Change it to |
|---|---|---|
| `ACQUISITION_SCOPE` | Ready for dev only | `all` to download whole files |
| `ACQUISITION_DISCOVERY` | off | `on` to search GitHub for public Figma files |
| `FIGMA_REQUESTS_PER_MINUTE` | 12 | lower if Figma still rate-limits |

## Other fixes on this branch

`docs/wireframe-library/manifest.json` was stored in Git LFS. A checkout
without LFS got a pointer file, and every Librarian route failed with
`Unexpected token 'v'`. It is now a normal file.

Acquisition only runs in development, not in a deployment. The scheduled
job in `READY-FOR-DEV-IMPORT.md` covers deployments and reads the same file list.
