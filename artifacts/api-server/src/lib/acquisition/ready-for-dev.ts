/**
 * "Ready for dev" intake (RD-xx in docs/requirements/ready-for-dev-intake.md).
 * Sami marks frames and sections as Ready for dev in Figma Dev Mode. The REST
 * API reports that as `devStatus: { type: "READY_FOR_DEV" }` on FRAME and
 * SECTION nodes. These pure functions find those nodes in a shallow file
 * response, so the worker downloads only what was prepared.
 */
export type AcquisitionScope = "all" | "ready-for-dev";

/** RD-01: scope comes from ACQUISITION_SCOPE; anything unknown means "all". */
export function acquisitionScope(value = process.env.ACQUISITION_SCOPE): AcquisitionScope {
  return value?.trim().toLowerCase() === "ready-for-dev" ? "ready-for-dev" : "all";
}

/** RD-02: depth of the outline request. Pages > sections > frames needs 3. */
export const READY_FOR_DEV_DEPTH = 3;

export interface ReadyNode { id: string; name: string; type: string; pageName: string }

/**
 * RD-03: every node marked READY_FOR_DEV, outermost first. A frame inside a
 * section that is itself marked is not listed again, because downloading the
 * section already includes it.
 */
export function readyForDevNodes(document: any): ReadyNode[] {
  const found: ReadyNode[] = [];
  const visit = (node: any, pageName: string) => {
    if (node?.type === "CANVAS") pageName = node.name ?? "";
    if (node?.devStatus?.type === "READY_FOR_DEV" && node.type !== "CANVAS") {
      found.push({ id: node.id, name: node.name ?? node.id, type: node.type, pageName });
      return;
    }
    for (const child of node?.children ?? []) visit(child, pageName);
  };
  visit(document, "");
  return found;
}

/**
 * RD-04: assemble downloaded parts into one document. Whole pages (CANVAS)
 * are kept as they are; ready-for-dev nodes are grouped under a page node
 * named after the page they came from, so inventory() still sees
 * page > section/frame structure.
 */
export function assembleDocument(parts: { pageName: string | null; node: any }[]) {
  const children: any[] = [];
  const pages = new Map<string, any>();
  for (const { pageName, node } of parts) {
    if (node?.type === "CANVAS") { children.push(node); continue; }
    const name = pageName ?? "";
    let page = pages.get(name);
    if (!page) {
      page = { id: `page:${name}`, name, type: "CANVAS", children: [] };
      pages.set(name, page);
      children.push(page);
    }
    page.children.push(node);
  }
  return { id: "0:0", name: "Document", type: "DOCUMENT", children };
}

/** RD-05: how long to wait before checking a file with nothing marked yet. */
export const NOTHING_READY_RECHECK_MS = 6 * 3600_000;
