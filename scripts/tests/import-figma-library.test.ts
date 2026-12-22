import assert from "node:assert/strict";
import { test } from "node:test";
import { parseCliArgs } from "../src/import-figma-library.ts";

test("FI-19 parses a fixture run", () => {
  const r = parseCliArgs(["--", "--fixture", "f.json", "--organization", "acme", "--rows"]);
  assert.deepEqual(r, {
    ok: true,
    args: { source: { kind: "fixture", path: "f.json" }, organization: "acme", libraryName: undefined, output: "./imported-library.json", withRows: true },
  });
});

test("FI-19 reads the key out of a Figma URL", () => {
  const r = parseCliArgs(["--figma-file", "https://www.figma.com/design/KEY123456/x", "--organization", "acme"]);
  assert.equal(r.ok && r.args.source.kind === "figma" && r.args.source.fileKey, "KEY123456");
});

test("FI-19 rejects a token argument, two sources, and missing organization", () => {
  const r = parseCliArgs(["--figma-access-token", "secret", "--figma-file", "KEY123456", "--fixture", "f.json"]);
  assert.equal(r.ok, false);
  assert.ok(!r.ok && r.errors.includes("Unknown argument: --figma-access-token"));
  assert.ok(!r.ok && r.errors.includes("Give exactly one of --figma-file or --fixture"));
  assert.ok(!r.ok && r.errors.includes("--organization is required"));
});
