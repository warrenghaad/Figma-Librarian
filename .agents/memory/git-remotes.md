---
name: Git remote direction and push quirks
description: Which GitHub repo is primary, why pushes hung, and why attached_assets must stay tracked.
---
This project is the primary repo; it pushes to GitHub warrenghaad/Figma-Librarian. Dirac-the-Cobber is a fetch-only source that gets merged in here, never pushed to.

**Why:** The user (2026-12-07) said they don't want this to point to Dirac; Dirac should merge into this.

**How to apply:**
- Shell `git push` works through Replit's GitHub proxy. If a push hangs at git-lfs pre-push, look for a stale `remote.<name>.lfsurl` pointing at a dead ssh host.
- The platform ignore file excludes `attached_assets/*`, and task merges have twice deleted the user's Figma kits/ZIPs/tokens from it. Keep the `!attached_assets/*` negation in `.gitignore` and check the attachments after merges.
- Shell git writes need the `DANGEROUSLY_ALLOW_GIT=1` prefix.
