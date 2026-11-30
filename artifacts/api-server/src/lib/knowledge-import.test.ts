import { vi, describe, it, expect, beforeEach } from "vitest";
import { emptyKnowledge } from "@workspace/wireframe-librarian";
const state = vi.hoisted(() => ({ store: null as any, bytes: Buffer.from(""), read: vi.fn(), preview: vi.fn() }));
vi.mock("./knowledge-store", () => ({
  readKnowledge: async () => structuredClone(state.store),
  editKnowledge: async (edit: any) => edit(state.store),
}));
vi.mock("./figma-evidence", () => ({
  figmaRead: (...args: any[]) => state.read(...args),
  saveEvidence: async (bytes: Buffer) => { state.bytes = bytes; return "figma-evidence/snapshot"; },
  readEvidence: async () => state.bytes,
  cachePreview: (...args: any[]) => state.preview(...args),
  FigmaRateLimit: class extends Error { constructor(public retryAt: string) { super("Rate limited"); } },
}));
import { startImport, runImport } from "./knowledge-import";
import { FigmaRateLimit } from "./figma-evidence";
const url = "https://www.figma.com/design/ExczpBO9Af1bCymcLZ6D0P/test?node-id=83-426";
const raw = { name: "Test", version: "1", document: { id: "0:0", type: "DOCUMENT", children: [{ id: "0:1", name: "Page", type: "CANVAS", children: [{ id: "1:1", type: "COMPONENT", name: "Control", children: [] }, { id: "2:1", type: "FRAME", name: "Screen", children: [] }] }] } };
beforeEach(() => { state.store = emptyKnowledge(); state.read.mockReset(); state.preview.mockReset(); state.read.mockResolvedValue(raw); state.preview.mockResolvedValue("figma-evidence/preview"); });
describe("Resumable full document intake", () => {
  it("fetches the whole file and separates preview from selection", async () => {
    const j = await startImport(url, "ui"); await runImport(j.id);
    expect(state.read).toHaveBeenCalledWith("/files/ExczpBO9Af1bCymcLZ6D0P");
    expect(state.store.assets).toHaveLength(0);
    expect(state.store.jobs[0].candidates).toHaveLength(2);
    await runImport(j.id, ["1:1"]);
    expect(state.store.assets).toHaveLength(1);
    expect(state.store.jobs[0].status).toBe("complete");
    await runImport(j.id, ["2:1"]);
    expect(state.store.assets).toHaveLength(2);
    expect(state.read).toHaveBeenCalledTimes(1);
  });
  it("preserves pending source and resumes a document access failure", async () => {
    state.read.mockRejectedValueOnce(new Error("Figma HTTP 403: denied"));
    const j = await startImport(url, "ui"); await runImport(j.id);
    expect(state.store.sources).toHaveLength(1);
    expect(state.store.jobs[0].status).toBe("error");
    await runImport(j.id);
    expect(state.store.jobs[0].status).toBe("preview");
  });
  it("imports cached structures when preview requests are rate limited", async () => {
    const j = await startImport(url, "ui"); await runImport(j.id);
    state.preview.mockRejectedValueOnce(new FigmaRateLimit("2099-01-01T00:00:00Z"));
    await runImport(j.id, ["1:1", "2:1"]);
    expect(state.store.assets).toHaveLength(2);
    expect(state.store.assets.every((a: any) => !!a.previewError)).toBe(true);
    expect(state.preview).toHaveBeenCalledTimes(1);
    expect(state.store.jobs[0].retryAt).toBe("2099-01-01T00:00:00Z");
  });
  it("does not duplicate already completed selections", async () => {
    const j = await startImport(url, "ui"); await runImport(j.id);
    await runImport(j.id, ["1:1"]); await runImport(j.id, ["1:1"]);
    expect(state.store.assets).toHaveLength(1);
    expect(state.preview).toHaveBeenCalledTimes(1);
  });
  it("retains missing records after re-import", async () => {
    const j = await startImport(url, "ui"); await runImport(j.id); await runImport(j.id, ["1:1"]);
    state.read.mockResolvedValue({ ...raw, version: "2", document: { id: "0:0", type: "DOCUMENT", children: [] } });
    const next = await startImport(url, "ui"); await runImport(next.id);
    expect(state.store.assets[0].present).toBe(false);
    expect(state.store.definitions).toHaveLength(1);
    expect(state.store.conflicts).toHaveLength(1);
  });
  it("rejects old job selections after a newer source fetch", async () => {
    const old = await startImport(url, "ui"); await runImport(old.id); await runImport(old.id, ["1:1"]);
    state.read.mockResolvedValue({ ...raw, version: "2" });
    const latest = await startImport(url, "ui"); await runImport(latest.id);
    const before = structuredClone(state.store.assets);
    await runImport(old.id, ["2:1"]);
    expect(state.store.jobs.find((j: any) => j.id === old.id).error).toContain("historical");
    expect(state.store.assets).toEqual(before);
    expect(state.store.assets[0].evidence.version).toBe("2");
  });
  it("preserves unchanged cached previews during a rate-limited duplicate import", async () => {
    const old = await startImport(url, "ui"); await runImport(old.id); await runImport(old.id, ["1:1"]);
    state.preview.mockRejectedValue(new FigmaRateLimit("2099-01-01T00:00:00Z"));
    const next = await startImport(url, "ui"); await runImport(next.id); await runImport(next.id, ["1:1"]);
    expect(state.preview).toHaveBeenCalledTimes(1);
    expect(state.store.assets[0].preview).toBe("figma-evidence/preview");
    expect(state.store.assets[0].previewError).toBeUndefined();
    expect(state.store.jobs.find((j: any) => j.id === next.id).status).toBe("complete");
  });
});
