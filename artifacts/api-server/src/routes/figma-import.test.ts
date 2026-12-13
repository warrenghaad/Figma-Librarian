import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { FetchLike } from "@workspace/figma-importer";
import { handleFigmaImport } from "./figma-import";

const fixture = JSON.parse(
  readFileSync(new URL("../../../../lib/figma-importer/fixtures/sample-file.json", import.meta.url), "utf8"),
);
const okFetch: FetchLike = async () => ({ ok: true, status: 200, statusText: "OK", json: async () => fixture });
const deps = { accessToken: "test-token", now: () => "2026-12-13T00:00:00.000Z", fetchImpl: okFetch };

describe("FI-18 handleFigmaImport", () => {
  it("400 on missing fields", async () => {
    const out = await handleFigmaImport({}, deps);
    expect(out.status).toBe(400);
    expect(out.body.success).toBe(false);
  });
  it("503 when the server has no token", async () => {
    const out = await handleFigmaImport({ figmaFile: "KEY123456", organization: "acme" }, { ...deps, accessToken: undefined });
    expect(out.status).toBe(503);
  });
  it("400 on a bad file reference", async () => {
    const out = await handleFigmaImport({ figmaFile: "https://example.com/x", organization: "acme" }, deps);
    expect(out.status).toBe(400);
  });
  it("200 with the import result for a file URL", async () => {
    const out = await handleFigmaImport(
      { figmaFile: "https://www.figma.com/design/KEY123456/x", organization: "acme" },
      deps,
    );
    expect(out.status).toBe(200);
    if (!out.body.success) throw new Error("expected success");
    expect(out.body.result.figmaFileKey).toBe("KEY123456");
    expect(out.body.result.summary.totalComponents).toBe(10);
  });
  it("502 when Figma refuses", async () => {
    const denied: FetchLike = async () => ({ ok: false, status: 403, statusText: "Forbidden", json: async () => ({}) });
    const out = await handleFigmaImport({ figmaFile: "KEY123456", organization: "acme" }, { ...deps, fetchImpl: denied });
    expect(out.status).toBe(502);
  });
  it("422 when the import does not validate", async () => {
    const empty: FetchLike = async () => ({
      ok: true, status: 200, statusText: "OK",
      json: async () => ({ name: "", document: { id: "0:0", name: "d", type: "DOCUMENT", children: [] } }),
    });
    const out = await handleFigmaImport({ figmaFile: "KEY123456", organization: "acme" }, { ...deps, fetchImpl: empty });
    expect(out.status).toBe(422);
  });
});
