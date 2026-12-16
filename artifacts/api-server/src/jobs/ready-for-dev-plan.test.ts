import { describe, expect, it } from "vitest";
import { configuredFiles, notYetImported, candidatesToSelect } from "./ready-for-dev-plan";
import { diffStores } from "../lib/knowledge-supabase";
import { emptyKnowledge } from "@workspace/wireframe-librarian";

describe("configuredFiles", () => {
  it("reads keys and links, and treats boards as flowcharts", () => {
    expect(configuredFiles("abcDEF1234567890, https://www.figma.com/board/BoardKey12345678/x?node-id=1-2\n")).toEqual([
      { fileKey: "abcDEF1234567890", domain: "ui" },
      { fileKey: "BoardKey12345678", domain: "flowchart" },
    ]);
  });
  it("ignores numbers and blanks", () => expect(configuredFiles(" 1234567890123 ,, ")).toEqual([]));
});

describe("notYetImported", () => {
  it("drops nodes already in the registry at this version", () => {
    const ready = [{ id: "1:2", name: "A", type: "FRAME", pageName: "P" }, { id: "1:3", name: "B", type: "FRAME", pageName: "P" }];
    expect(notYetImported(ready, new Set(["1:2"])).map(n => n.id)).toEqual(["1:3"]);
  });
});

describe("candidatesToSelect", () => {
  const doc = { id: "0:0", type: "DOCUMENT", children: [{ id: "1:1", type: "CANVAS", name: "Page", children: [
    { id: "2:1", type: "SECTION", name: "Ready section", children: [
      { id: "3:1", type: "FRAME", name: "Screen", children: [{ id: "4:1", type: "COMPONENT", name: "Button", children: [] }] },
    ] },
    { id: "2:2", type: "FRAME", name: "Not ready", children: [{ id: "4:2", type: "COMPONENT", name: "Other", children: [] }] },
  ] }] };
  it("selects the ready node and everything importable inside it, nothing else", () => {
    expect(candidatesToSelect(doc, ["2:1"]).sort()).toEqual(["2:1", "3:1", "4:1"]);
  });
});

describe("diffStores", () => {
  it("writes only changed records and deletes removed ones", () => {
    const before = emptyKnowledge();
    before.jobs = [{ id: "j1", sourceId: "s", status: "pending", progress: "", selectedIds: [], importedIds: [], candidates: [] },
      { id: "j2", sourceId: "s", status: "pending", progress: "", selectedIds: [], importedIds: [], candidates: [] }];
    const after = structuredClone(before);
    after.jobs[0].status = "complete";
    after.jobs.splice(1, 1);
    after.history.push({ at: "t", targetId: "x", action: "a", before: null, after: null, note: "" });
    const jobs = diffStores(before, after).find(d => d.collection === "jobs")!;
    expect(jobs.upserts.map(r => r.id)).toEqual(["j1"]);
    expect(jobs.deletes).toEqual(["j2"]);
    expect(diffStores(before, after).find(d => d.collection === "history")!.upserts.map(r => r.id)).toEqual(["00000000"]);
    expect(diffStores(before, before).every(d => !d.upserts.length && !d.deletes.length)).toBe(true);
  });
});
