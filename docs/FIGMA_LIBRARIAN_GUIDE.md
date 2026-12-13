# Figma Librarian: importing a component library

This page says how to run the import. What the import does, rule by rule, is in
[requirements/figma-import.md](requirements/figma-import.md). If the two ever disagree, the
requirements and their tests win.

## Try it on the fixture (no token needed)

```bash
pnpm install
pnpm --filter @workspace/scripts run import:figma -- \
  --fixture ../lib/figma-importer/fixtures/sample-file.json \
  --organization acme --output ./acme-library.json --rows
```

## Import a real file

```bash
export FIGMA_ACCESS_TOKEN=...   # a Figma personal access token with read access to the file
pnpm --filter @workspace/scripts run import:figma -- \
  --figma-file "https://www.figma.com/design/<FILE_KEY>/..." \
  --organization acme --library-name "Acme Design System"
```

The output JSON holds the manifest, one mapping per component, the extracted tokens, a summary,
and the validation result. Exit code 1 means the manifest did not validate; the errors are printed.

## From code

```ts
import { runImport, toRegistryRows } from "@workspace/figma-importer";

const result = runImport(figmaFileJson, {
  figmaFileKey: "KEY",
  organization: "acme",
  now: new Date().toISOString(),
});
const rows = toRegistryRows(result); // ready to insert; nothing is written for you
```

`importFromFigma` does the same after fetching the file once from the Figma API.

## Getting good results from a Figma file

The rules read names and enclosing frames, so:

- Put components under a page or frame named `Tier 1` .. `Tier 4` to set their tier (FI-07).
- Use words from the family and shape tables in the component name, for example
  `Entity Card`, `Task Step`, `Circle Avatar`, `Arrow Connector` (FI-06, FI-08).
- Use component sets with `Property=Value` variant names (FI-05).
- Components that match no family rule are listed as unmapped and imported as `tier1`.

Every imported component is marked `pending-review`.

## Not done yet

Writing to Supabase, import status, organization-specific libraries in the Librarian plan
endpoint, and mounting the HTTP route. See "Out of scope" and "Open decisions" in the requirements.
