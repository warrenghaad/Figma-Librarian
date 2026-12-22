---
name: research-intake
description: Bring Sami's exported Claude chats, research reports and Drive docs into the repo as cited, non-binding research notes that feed the Librarian's requirements. Use when Sami pastes or exports a chat or research, or points at a Drive doc about the Librarian.
---

# Research intake

Claude sessions cannot search Sami's claude.ai chat history or research runs.
They can read what Sami pastes or exports, Google Drive files, and published
artifacts. This skill turns that material into notes the Librarian can use.

## Steps

1. **Get the source.** A pasted chat, an exported file in the upload folder,
   or a Drive doc id (Drive `search_files` with `fullText contains`).
   Record title, date, where it came from and which tool wrote it.
2. **File the original** unchanged under `docs/research/sources/` as
   `<yyyy-mm-dd>-<short-name>.md`. Never edit the original afterwards.
3. **Write a note** at `docs/research/<short-name>.md` with:
   - Findings: one line each, with the link or section it came from.
   - Status of each finding: `checked` (you verified it against the code,
     a doc or the web today), `unchecked`, or `outdated` (and why).
   - Proposed requirements: new TL-/FI- style rows, marked `proposal`.
4. **Check facts that drift**: seats, plan limits, prices, library versions.
   Example: one report says the Figma seat is Dev; `whoami` on 2026-12-15
   shows a Full seat, so drafts-only limits do not apply.
5. **Clean the vocabulary.** Replace retired terms (see
   `scripts/checks/check-terms.sh`) and names from hard rule 1 in `CLAUDE.md` in the note.
   Leave the original file as it was, and say in the note that you did.
6. **Link** the note from `docs/research/README.md`.

## Never

- Never turn a research claim into a rule. A note informs; Sami decides.
- Never copy private details beyond what the Librarian needs.
