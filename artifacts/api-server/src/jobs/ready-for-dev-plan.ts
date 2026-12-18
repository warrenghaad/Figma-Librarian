import { inventory } from "../lib/figma-structure";
import type { ReadyNode } from "../lib/acquisition/ready-for-dev";

/** Figma file keys or links from READY_FOR_DEV_FILES (comma, space or newline separated). */
export function configuredFiles(value = process.env.READY_FOR_DEV_FILES ?? ""): { fileKey: string; domain: "ui" | "flowchart" }[] {
  const out = new Map<string, "ui" | "flowchart">();
  for (const token of value.split(/[\s,]+/).filter(Boolean)) {
    const link = token.match(/figma\.com\/(design|file|board)\/([A-Za-z0-9]{10,128})/);
    if (link) out.set(link[2], link[1] === "board" ? "flowchart" : "ui");
    else if (/^[A-Za-z0-9]{10,128}$/.test(token) && !/^\d+$/.test(token)) out.set(token, "ui");
  }
  return [...out].map(([fileKey, domain]) => ({ fileKey, domain }));
}

/** Ready nodes not yet in the registry at this file version. */
export function notYetImported(ready: ReadyNode[], importedAtVersion: Set<string>) {
  return ready.filter(n => !importedAtVersion.has(n.id));
}

/**
 * Which import candidates to select: every ready node that is itself a
 * candidate, plus every candidate inside it (components, variants, frames).
 */
export function candidatesToSelect(document: any, readyIds: string[]): string[] {
  const found = inventory(document);
  const ready = new Set(readyIds);
  const insideReady = (id: string) => {
    for (let item = found.all.get(id); item; item = item.parent ? found.all.get(item.parent.id) : undefined) {
      if (ready.has(item.node.id)) return true;
    }
    return false;
  };
  return found.candidates.filter(c => insideReady(c.id)).map(c => c.id);
}
