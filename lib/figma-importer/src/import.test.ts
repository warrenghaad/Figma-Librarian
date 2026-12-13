/**
 * Tests for docs/requirements/figma-import.md. Each describe block names the requirement it
 * covers. All data comes from fixtures/sample-file.json; nothing reaches Figma or a database.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  FigmaApiError,
  assertFigmaFile,
  buildComponentId,
  classifyFamily,
  classifyShape,
  classifyTier,
  collectComponents,
  disambiguateIds,
  fetchFigmaFile,
  importFromFigma,
  importStatus,
  parseFigmaFileKey,
  parseVariantName,
  rgbToHex,
  runImport,
  slugify,
  toRegistryRows,
  validateManifest,
  type FetchLike,
  type FigmaFile,
} from "./index";

const fixture = assertFigmaFile(
  JSON.parse(readFileSync(new URL("../fixtures/sample-file.json", import.meta.url), "utf8")),
);
const options = { figmaFileKey: "FIXTUREKEY123", organization: "acme", libraryName: "Acme DS", now: "2026-12-13T00:00:00.000Z" };

function fakeFetch(body: unknown, status = 200): { fetchImpl: FetchLike; calls: Array<{ url: string; headers: Record<string, string> }> } {
  const calls: Array<{ url: string; headers: Record<string, string> }> = [];
  const fetchImpl: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers });
    return { ok: status < 400, status, statusText: status < 400 ? "OK" : "Forbidden", json: async () => body };
  };
  return { fetchImpl, calls };
}

describe("FI-01 parseFigmaFileKey", () => {
  it("accepts a raw key", () => expect(parseFigmaFileKey(" abcDEF123456 ")).toBe("abcDEF123456"));
  it("reads file, design and board URLs", () => {
    expect(parseFigmaFileKey("https://www.figma.com/file/KEY123abc/My-File")).toBe("KEY123abc");
    expect(parseFigmaFileKey("https://www.figma.com/design/KEY123abc/My-File?node-id=1-2")).toBe("KEY123abc");
    expect(parseFigmaFileKey("https://figma.com/board/KEY123abc/Jam")).toBe("KEY123abc");
  });
  it("uses the branch key for branch URLs", () => {
    expect(parseFigmaFileKey("https://www.figma.com/design/MAINkey123/branch/BRANCHkey9/File")).toBe("BRANCHkey9");
  });
  it("rejects other hosts and junk", () => {
    expect(() => parseFigmaFileKey("https://example.com/file/KEY123abc")).toThrow(/figma\.com/);
    expect(() => parseFigmaFileKey("not a key!")).toThrow();
  });
});

describe("FI-02 fetchFigmaFile", () => {
  it("makes one GET with the token header", async () => {
    const { fetchImpl, calls } = fakeFetch(fixture);
    await fetchFigmaFile({ fileKey: "K123456", accessToken: "tok", fetchImpl });
    expect(calls).toEqual([{ url: "https://api.figma.com/v1/files/K123456", headers: { "X-Figma-Token": "tok" } }]);
  });
  it("throws FigmaApiError with the status on non-2xx", async () => {
    const { fetchImpl } = fakeFetch({}, 403);
    await expect(fetchFigmaFile({ fileKey: "K123456", accessToken: "tok", fetchImpl })).rejects.toMatchObject({
      name: "FigmaApiError",
      status: 403,
    });
    expect(new FigmaApiError(403, "x")).toBeInstanceOf(Error);
  });
  it("refuses a missing token and a non-file body", async () => {
    await expect(fetchFigmaFile({ fileKey: "K123456", accessToken: "" })).rejects.toThrow(/token/);
    const { fetchImpl } = fakeFetch({ nope: true });
    await expect(fetchFigmaFile({ fileKey: "K123456", accessToken: "t", fetchImpl })).rejects.toThrow(/not a Figma file/);
  });
  it("importFromFigma fetches once and imports", async () => {
    const { fetchImpl, calls } = fakeFetch(fixture);
    const result = await importFromFigma({ ...options, accessToken: "tok", fetchImpl });
    expect(calls).toHaveLength(1);
    expect(result.summary.totalComponents).toBe(10);
  });
});

describe("FI-03 / FI-04 collectComponents", () => {
  const { components, instancesSkipped } = collectComponents(fixture);
  it("returns component sets and standalone components in document order", () => {
    expect(components.map((c) => c.name)).toEqual([
      "Button",
      "Circle Avatar",
      "Arrow Connector",
      "Square Icon",
      "Header",
      "Entity Card - Selected",
      "Task Step",
      "Widget",
      "Badge",
      "Badge",
    ]);
  });
  it("never counts instances as components, including instances inside components", () => {
    expect(instancesSkipped).toBe(2);
    expect(components.some((c) => c.nodeId === "2:3" || c.nodeId === "2:4" || c.nodeId === "2:5")).toBe(false);
  });
  it("records the page and enclosing frames", () => {
    expect(components.find((c) => c.name === "Header")?.path).toEqual(["Screens", "Tier 3 - Organisms"]);
  });
  it("takes a component set's size from its first variant", () => {
    const button = components[0];
    expect([button.kind, button.width, button.height, button.strokeWeight]).toEqual(["component-set", 96, 32, 1]);
  });
});

describe("FI-05 variants", () => {
  it("parses variant names", () => {
    expect(parseVariantName("Size=Large, State=Hover")).toEqual({ Size: "Large", State: "Hover" });
    expect(parseVariantName("Plain name")).toEqual({});
  });
  it("attaches variants to their set", () => {
    const button = collectComponents(fixture).components[0];
    expect(button.variants).toEqual([
      { nodeId: "1:2", name: "Size=Small, State=Default", properties: { Size: "Small", State: "Default" } },
      { nodeId: "1:3", name: "Size=Large, State=Default", properties: { Size: "Large", State: "Default" } },
    ]);
  });
});

describe("FI-06 classifyFamily", () => {
  it("matches whole words, specific families first", () => {
    expect(classifyFamily("Entity Card - Selected")).toEqual({ family: "knowledge-graph", matched: true });
    expect(classifyFamily("Task Step")).toEqual({ family: "workflow", matched: true });
    expect(classifyFamily("Button")).toEqual({ family: "tier1", matched: true });
  });
  it("does not match inside words", () => {
    expect(classifyFamily("Canvas")).toEqual({ family: "tier1", matched: false });
  });
});

describe("FI-07 classifyTier", () => {
  it("prefers the innermost frame naming a tier", () => {
    expect(classifyTier("Header", ["Tier 1 page", "Tier 3 - Organisms"])).toEqual({ tier: 3, matched: true });
  });
  it("falls back to name keywords, then 2", () => {
    expect(classifyTier("Landing Page", [])).toEqual({ tier: 4, matched: true });
    expect(classifyTier("Widget", ["Misc"])).toEqual({ tier: 2, matched: false });
  });
});

describe("FI-08 classifyShape", () => {
  it("uses name keywords first", () => {
    expect(classifyShape("Circle Avatar", 40, 40).shape).toBe("ellipse");
    expect(classifyShape("Arrow Connector", 120, 8).shape).toBe("arrow");
  });
  it("does not turn a square into an ellipse", () => {
    expect(classifyShape("Square Icon", 24, 24)).toEqual({ shape: "rounded-rect", matched: false });
  });
  it("uses aspect ratio for wide or tall components", () => {
    expect(classifyShape("Header", 1200, 64).shape).toBe("rectangle");
    expect(classifyShape("Thing", 0, 0).shape).toBe("rounded-rect");
  });
});

describe("FI-09 ids", () => {
  it("builds prefix.shape.slug", () => {
    expect(slugify("Text Input / Large!")).toBe("text-input-large");
    expect(buildComponentId("knowledge-graph", "rounded-rect", "Entity Card - Selected")).toBe(
      "kg.rounded-rect.entity-card-selected",
    );
    expect(buildComponentId("tier1", "rectangle", "!!!")).toBe("prim.rectangle.unnamed");
  });
  it("disambiguates duplicates in order", () => {
    expect(disambiguateIds(["a", "a", "b", "a"]).ids).toEqual(["a", "a-2", "b", "a-3"]);
  });
});

describe("FI-10 to FI-16 runImport on the fixture", () => {
  const result = runImport(fixture, options);
  const byName = (n: string) => result.componentMappings.find((m) => m.figmaName === n)!;

  it("is valid and counts components, variants, instances", () => {
    expect(result.validation.errors).toEqual([]);
    expect(result.validation.valid).toBe(true);
    expect(result.summary).toEqual({
      totalComponents: 10,
      totalVariants: 2,
      instancesSkipped: 2,
      unmappedComponents: ["Circle Avatar", "Arrow Connector", "Widget"],
    });
  });
  it("sets default axes from shape (FI-10)", () => {
    expect(byName("Arrow Connector").axes).toEqual({ a1: 2, a2: 0, a3: 2, a4: 0, a5: 1 });
    expect(byName("Arrow Connector").maxAxes).toEqual({ a1: 2, a2: 4, a3: 4, a4: 4, a5: 4 });
    expect(byName("Circle Avatar").axes.a1).toBe(1);
  });
  it("renames duplicate ids and warns (FI-11)", () => {
    const badges = result.componentMappings.filter((m) => m.figmaName === "Badge").map((m) => m.manifestComponentId);
    expect(badges).toEqual(["prim.rectangle.badge", "prim.rectangle.badge-2"]);
    expect(result.validation.warnings).toContain('Duplicate component id "prim.rectangle.badge" renamed to "prim.rectangle.badge-2"');
  });
  it("extracts tokens from components only (FI-12)", () => {
    expect(rgbToHex({ r: 0, g: 0.4, b: 0.8 })).toBe("#0066cc");
    expect(result.tokens.colors).toEqual({
      "color.prim.rectangle.button": "#0066cc",
      "color.prim.ellipse.circle-avatar": "#e6e6e6",
      "color.prim.rectangle.header": "#ffffff",
      "color.kg.rectangle.entity-card-selected": "#339933",
    });
    expect(result.tokens.strokes).toEqual({ "stroke.prim.rectangle.button": 1, "stroke.prim.arrow.arrow-connector": 2 });
  });
  it("builds manifest tokens (FI-13)", () => {
    expect(result.manifest.tokens.palette).toEqual(["#0066cc", "#e6e6e6", "#ffffff", "#339933"]);
    expect(result.manifest.tokens.sizeScale.widths).toEqual([24, 40, 48, 96, 100, 120, 180, 200, 1200]);
    expect(result.manifest.tokens.strokeScale).toEqual([1, 2]);
  });
  it("builds manifest components with source metadata (FI-14)", () => {
    const header = result.manifest.components.find((c) => c.figmaNodeId === "2:2")!;
    expect(header).toMatchObject({
      id: "prim.rectangle.header",
      tier: 3,
      fileKey: "FIXTUREKEY123",
      mappingStatus: "pending-review",
      sourceMetadata: { fileKey: "FIXTUREKEY123", nodeId: "2:2", page: "Screens" },
    });
    expect(result.manifest.name).toBe("Acme DS");
  });
  it("is deterministic (FI-16)", () => {
    expect(runImport(fixture, options)).toEqual(result);
  });
  it("defaults libraryName to organization and requires organization", () => {
    expect(runImport(fixture, { ...options, libraryName: " " }).libraryName).toBe("acme");
    expect(() => runImport(fixture, { ...options, organization: "" })).toThrow(/organization/);
  });
});

describe("FI-15 validateManifest", () => {
  it("reports empty files and bad axes", () => {
    const empty: FigmaFile = { name: "", document: { id: "0:0", name: "d", type: "DOCUMENT", children: [] } };
    const r = runImport(empty, options);
    expect(r.validation.valid).toBe(false);
    expect(r.validation.errors).toContain("Manifest has no components");
    expect(r.validation.warnings).toContain("No solid fill colours found; palette is empty");

    const bad = structuredClone(runImport(fixture, options).manifest);
    bad.components[0].axes.a2 = 5;
    bad.compositions = [{ id: "c1", slots: [{ componentId: "missing" }] } as never];
    const errors = validateManifest(bad).errors;
    expect(errors.some((e) => e.includes("a2 must be an integer 0-4"))).toBe(true);
    expect(errors).toContain("Composition c1 references missing component: missing");
  });
});

describe("FI-17 toRegistryRows", () => {
  it("builds rows matching the registry schema without a database", () => {
    const result = runImport(fixture, options);
    const rows = toRegistryRows(result);
    expect(rows.libraryRegistry).toMatchObject({ organization: "acme", libraryName: "Acme DS", figmaFileId: "FIXTUREKEY123" });
    expect(rows.libraryRegistry.enabledAxes).toEqual(["a1", "a2", "a3", "a4", "a5"]);
    expect(rows.componentMappings).toHaveLength(10);
    expect(rows.extractedTokens.map((t) => t.name)).toEqual(["colors", "sizes", "strokes"]);
    expect(rows.importHistory).toMatchObject({ totalComponents: 10, totalVariants: 2, status: "partial" });
  });
  it("derives status from validation and unmapped components", () => {
    const result = runImport(fixture, options);
    expect(importStatus({ ...result, validation: { valid: false, errors: ["x"], warnings: [] } })).toBe("failed");
    expect(importStatus({ ...result, summary: { ...result.summary, unmappedComponents: [] } })).toBe("success");
  });
});
