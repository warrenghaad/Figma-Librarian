import { describe, it, expect } from "vitest";
import { emptyKnowledge, semanticLookup, validateStructure, type KnowledgeSource } from "@workspace/wireframe-librarian";
import { inventory, mergeAsset, parseFigmaUrl, structure } from "./figma-structure";
import { reviewKnowledge } from "./knowledge-review";

const source: KnowledgeSource = { id: "figma.example", fileKey: "example", url: "https://www.figma.com/design/example", label: "Test", domain: "ui", version: "v1", status: "accessible", attribution: "", permissions: "", pages: [], coverage: {} };
const text = { id: "2:1", type: "TEXT", name: "Label", characters: "Continue", absoluteBoundingBox: { x: 2, y: 3, width: 20, height: 10 } };
const node = { id: "1:1", type: "COMPONENT", name: "Rounded", absoluteBoundingBox: { x: 0, y: 0, width: 30, height: 20 }, children: [text] };
const evidence = { sourceId: source.id, nodeId: node.id, version: "v1", snapshot: "figma-evidence/test" };
const candidate = { id: node.id, kind: "component", label: node.name, page: "Page" };
function imported() {
  const store = emptyKnowledge();
  store.sources.push(structuredClone(source));
  const asset = mergeAsset(store, source, candidate, node, undefined, { ...evidence });
  return { store, asset, assertion: store.assertions[0] };
}
describe("Figma structured knowledge", () => {
  it("validates URLs and treats a linked node as entry rather than boundary", () => {
    expect(parseFigmaUrl("https://www.figma.com/design/ExczpBO9Af1bCymcLZ6D0P/title?node-id=83-426").entryNode).toBe("83:426");
    for (const url of ["http://www.figma.com/design/ExczpBO9Af1bCymcLZ6D0P", "https://evil.com/design/ExczpBO9Af1bCymcLZ6D0P", "https://figma.com.evil.com/design/ExczpBO9Af1bCymcLZ6D0P"]) expect(() => parseFigmaUrl(url)).toThrow();
  });
  it("inventories all pages and variants, including unpublished components and instance references", () => {
    const found = inventory({ id: "0:0", type: "DOCUMENT", children: [{ id: "0:1", type: "CANVAS", name: "A", children: [{ id: "3:1", type: "COMPONENT_SET", children: [node] }] }, { id: "0:2", type: "CANVAS", name: "B", children: [{ id: "4:1", type: "FRAME", children: [{ id: "5:1", type: "INSTANCE", componentId: "1:1" }] }] }] });
    expect(found.candidates.map(c => c.kind)).toEqual(["component-set", "variant", "template"]);
    expect(found.all.get("5:1")?.node.componentId).toBe("1:1");
    expect(found.counts.CANVAS).toBe(2);
  });
  it("never infers a workflow terminator from a rounded UI component", () => {
    const { assertion } = imported();
    expect(assertion.purposes).toContain("action");
    expect(assertion.roles).not.toContain("terminator");
    expect(assertion.tier).toBe("unknown");
    expect(Object.values(assertion.axes).every(a => a.value === "unknown")).toBe(true);
  });
  it("leaves name-only guesses unresolved", () => {
    const s = emptyKnowledge();
    mergeAsset(s, source, candidate, { ...node, name: "Submit Button", children: [] }, undefined, evidence);
    expect(s.assertions[0].status).toBe("unresolved");
  });
  it("preserves corrections and approvals across duplicate imports", () => {
    const { store, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Reviewed label and layout", roles: ["primary-action"], need: "primary-action" });
    mergeAsset(store, source, candidate, node, undefined, { ...evidence, version: "v2" });
    store.sources[0].version = "v2";
    expect(store.assets).toHaveLength(1);
    expect(store.assertions[0].roles).toEqual(["primary-action"]);
    expect(store.assertions[0].status).toBe("approved");
    expect(store.history).toHaveLength(1);
    expect(semanticLookup(store, "PRIMARY-ACTION").status).toBe("resolved");
  });
  it("retains reviewed knowledge with conflicts on source changes and blocks stale lookup", () => {
    const { store, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Evidence reviewed", roles: ["primary-action"], need: "primary-action" });
    mergeAsset(store, source, candidate, { ...node, children: [{ ...text, characters: "Delete" }] }, undefined, { ...evidence, version: "v2" });
    store.sources[0].version = "v2";
    expect(store.conflicts).toHaveLength(1);
    expect(assertion.roles).toEqual(["primary-action"]);
    expect(assertion.status).toBe("needs-review");
    expect(semanticLookup(store, "primary-action").status).toBe("unresolved");
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Changed source inspected", roles: ["destructive-action"], need: "destructive-action" });
    expect(store.conflicts[0].resolved).toBe(true);
    expect(semanticLookup(store, "destructive-action").status).toBe("resolved");
    expect(semanticLookup(store, "primary-action").status).toBe("unresolved");
  });
  it("rejects unsupported renderer shapes and image fills", () => {
    expect(validateStructure(structure(node))).toEqual([]);
    expect(validateStructure(structure({ ...node, type: "VECTOR" }))).toContain("Unsupported VECTOR");
    expect(validateStructure(structure({ ...node, fills: [{ type: "IMAGE" }] }))).toContain("Non-solid fills require source preview");
    expect(validateStructure(structure({ ...node, absoluteBoundingBox: undefined }))).toContain("Missing or invalid bounds");
  });
  it("stores source variant and nested instance relationships without approving them", () => {
    const s = emptyKnowledge();
    mergeAsset(s, source, candidate, { ...node, children: [{ ...text, type: "INSTANCE", componentId: "9:1" }] }, { id: "8:1", type: "COMPONENT_SET" }, evidence);
    expect(s.relationships.map(r => r.type)).toEqual(["variant-of", "instance-of"]);
    expect(s.relationships.every(r => r.status === "proposed")).toBe(true);
  });
  it("rejects approval of missing evidence or removed assets", () => {
    const { store, asset, assertion } = imported();
    asset.present = false;
    expect(() => reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Review" })).toThrow("missing");
    asset.present = true; asset.evidence.snapshot = "";
    expect(() => reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Review" })).toThrow("evidence");
  });
  it("supports custom multi-label purposes, axis corrections and tier constraints", () => {
    const { store, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "correct", note: "Evidence for emphasis", purposes: ["action", "publishing"], tier: 3, axes: { a1: 1, a2: 2 } });
    expect(assertion.purposes).toEqual(["action", "publishing"]);
    expect(assertion.axes.a2.rationale).toBe("Evidence for emphasis");
    expect(() => reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "correct", note: "Invalid", axes: { a9: 2 } })).toThrow();
  });
  it("returns alternatives without collapsing source identities", () => {
    const { store, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Reviewed", need: "action" });
    const other = { ...source, id: "figma.other", fileKey: "other" };
    store.sources.push(other);
    mergeAsset(store, other, candidate, node, undefined, { ...evidence, sourceId: other.id });
    reviewKnowledge(store, { targetId: store.assertions[1].id, targetType: "assertion", action: "approve", note: "Reviewed alternative", need: "action" });
    expect(semanticLookup(store, "action").status).toBe("alternatives");
    expect(new Set(semanticLookup(store, "action").candidates.map(c => c.asset.sourceId)).size).toBe(2);
  });
  it("preserves rejection and supports explicit re-review", () => {
    const { store, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "reject", note: "Not suitable" });
    mergeAsset(store, source, candidate, node, undefined, evidence);
    expect(assertion.status).toBe("rejected");
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "re-review", note: "Reconsider" });
    expect(assertion.status).toBe("needs-review");
    expect(store.history).toHaveLength(2);
  });
  it("rejects obsolete source evidence even if asset and rule agree", () => {
    const { store, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Reviewed", need: "action" });
    store.sources[0].version = "v2";
    expect(semanticLookup(store, "action").status).toBe("unresolved");
    expect(() => reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Old review", need: "action" })).toThrow("historical");
    expect(() => reviewKnowledge(store, { targetId: store.rules[0].id, targetType: "rule", action: "approve", note: "Old rule" })).toThrow("historical");
  });
  it("resolves lookup after a missing asset is restored and its latest evidence approved", () => {
    const { store, asset, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Initial review", need: "action" });
    asset.present = false;
    store.sources[0].version = "v2";
    store.conflicts.push({ id: "missing-v2", assetId: asset.id, previousVersion: "v1", currentVersion: "v2", reason: "Node missing", resolved: false });
    expect(semanticLookup(store, "action").status).toBe("unresolved");
    store.sources[0].version = "v3";
    mergeAsset(store, store.sources[0], candidate, node, undefined, { ...evidence, version: "v3" });
    expect(semanticLookup(store, "action").status).toBe("unresolved");
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Restored current source inspected", need: "action" });
    expect(store.conflicts.every(c => c.resolved)).toBe(true);
    expect(store.conflicts).toHaveLength(1);
    expect(semanticLookup(store, "action").status).toBe("resolved");
  });
  it("retires successive change conflicts only after reviewing the latest evidence", () => {
    const { store, asset, assertion } = imported();
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Initial review", need: "action" });
    for (const version of ["v2", "v3"]) {
      store.sources[0].version = version;
      mergeAsset(store, store.sources[0], candidate, { ...node, children: [{ ...text, characters: `Continue ${version}` }] }, undefined, { ...evidence, version });
    }
    expect(store.conflicts.filter(c => !c.resolved)).toHaveLength(2);
    expect(semanticLookup(store, "action").status).toBe("unresolved");
    reviewKnowledge(store, { targetId: assertion.id, targetType: "assertion", action: "approve", note: "Latest changes inspected", need: "action" });
    expect(store.conflicts.filter(c => !c.resolved)).toHaveLength(0);
    expect(asset.evidence.version).toBe("v3");
    expect(semanticLookup(store, "action").status).toBe("resolved");
  });
});
