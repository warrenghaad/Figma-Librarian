import { describe, expect, it } from "vitest";
import { acquisitionScope, assembleDocument, readyForDevNodes } from "./ready-for-dev";
import { inventory } from "../figma-structure";

const ready = { type: "READY_FOR_DEV" };
const doc = {
  id: "0:0", type: "DOCUMENT", children: [
    { id: "1:1", type: "CANVAS", name: "Screens", children: [
      { id: "2:1", type: "SECTION", name: "Onboarding", devStatus: ready, children: [
        { id: "3:1", type: "FRAME", name: "Welcome", devStatus: ready },
      ] },
      { id: "2:2", type: "SECTION", name: "Drafts", children: [
        { id: "3:2", type: "FRAME", name: "Reader", devStatus: ready },
        { id: "3:3", type: "FRAME", name: "Unfinished", devStatus: { type: "NONE" } },
      ] },
      { id: "2:3", type: "FRAME", name: "Done", devStatus: { type: "COMPLETED" } },
    ] },
    { id: "1:2", type: "CANVAS", name: "Scratch", children: [] },
  ],
};

describe("ready-for-dev intake", () => {
  it("RD-01 reads the scope and defaults to whole files", () => {
    expect(acquisitionScope("ready-for-dev")).toBe("ready-for-dev");
    expect(acquisitionScope(" Ready-For-Dev ")).toBe("ready-for-dev");
    expect(acquisitionScope(undefined)).toBe("all");
    expect(acquisitionScope("something")).toBe("all");
  });

  it("RD-03 lists only nodes marked Ready for dev, outermost first", () => {
    expect(readyForDevNodes(doc)).toEqual([
      { id: "2:1", name: "Onboarding", type: "SECTION", pageName: "Screens" },
      { id: "3:2", name: "Reader", type: "FRAME", pageName: "Screens" },
    ]);
  });

  it("RD-03 returns nothing when no node is marked", () => {
    expect(readyForDevNodes({ type: "DOCUMENT", children: [{ id: "1:1", type: "CANVAS", name: "P", children: [] }] })).toEqual([]);
  });

  it("RD-04 groups ready nodes under their page so inventory still finds templates", () => {
    const assembled = assembleDocument([
      { pageName: "Screens", node: { id: "3:2", type: "FRAME", name: "Reader", children: [] } },
      { pageName: "Screens", node: { id: "2:1", type: "SECTION", name: "Onboarding", children: [{ id: "3:1", type: "FRAME", name: "Welcome" }] } },
    ]);
    expect(assembled.children).toHaveLength(1);
    expect(assembled.children[0]).toMatchObject({ type: "CANVAS", name: "Screens" });
    const kinds = inventory(assembled).candidates.map(c => `${c.kind}:${c.label}`);
    expect(kinds).toContain("template:Reader");
    expect(kinds).toContain("template:Welcome");
  });

  it("RD-04 keeps whole pages as they are", () => {
    const page = { id: "1:1", type: "CANVAS", name: "Screens", children: [] };
    expect(assembleDocument([{ pageName: "Screens", node: page }]).children).toEqual([page]);
  });
});

describe("Figma request pacing", () => {
  it("RD-08 spaces request starts to stay under 15 a minute by default", async () => {
    const { startSpacingFor } = await import("../figma-evidence");
    expect(startSpacingFor(undefined)).toBe(5000);
    expect(startSpacingFor("15")).toBe(4000);
    expect(startSpacingFor("nonsense")).toBe(5000);
  });
});
