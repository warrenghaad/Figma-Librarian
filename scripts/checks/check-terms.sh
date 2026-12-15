#!/usr/bin/env bash
# Flags retired vocabulary and names barred by CLAUDE.md in files changed on this
# branch (vs origin/main by default). Pre-existing files are left alone until
# they are rewritten. The patterns are spelled with a character class so this
# script does not contain the retired words itself. CLAUDE.md is skipped
# because it has to name the rule.
set -euo pipefail
base="${1:-origin/main}"
pattern='\b[c]anon(ical|ically|ise|ize|s)?\b|[o]bsidian'
mapfile -t files < <(git diff --name-only --diff-filter=ACMR "$base"...HEAD -- . ':!pnpm-lock.yaml' ':!attached_assets' ':!docs/research/sources' ':!CLAUDE.md')
[ ${#files[@]} -eq 0 ] && { echo "check-terms: no changed files"; exit 0; }
if grep -nEi "$pattern" -- "${files[@]}"; then
  echo "check-terms: retired vocabulary found in changed files (see CLAUDE.md, hard rules 1-2)" >&2
  exit 1
fi
echo "check-terms: ${#files[@]} changed files clean"
