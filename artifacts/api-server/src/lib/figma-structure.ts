import { createHash } from "node:crypto";
import {
  validateStructure, type StructureNode, type KnowledgeStore, type KnowledgeSource,
  type KnowledgeAsset, type LogicAssertion, type Evidence,
} from "@workspace/wireframe-librarian";

export const assetId = (key: string, node: string) => `figma.${key}.${node}`;
export function parseFigmaUrl(value: string) {
  const url = new URL(value);
  const match = url.pathname.match(/^\/(design|file|board)\/([a-zA-Z0-9]{10,128})(?:\/|$)/);
  if (url.protocol !== "https:" || !["figma.com", "www.figma.com"].includes(url.hostname) || !match || url.username || url.password) throw new Error("Enter a Figma design/file/board HTTPS URL");
  const entryNode = url.searchParams.get("node-id")?.replace("-", ":");
  return { fileKey: match[2], entryNode, url: `https://www.figma.com/${match[1]}/${match[2]}${entryNode ? `?node-id=${encodeURIComponent(entryNode)}` : ""}` };
}
export function inventory(document: any) {
  const all = new Map<string, { node: any; parent?: any; page: string }>();
  const candidates: { id: string; label: string; kind: string; page: string }[] = [];
  const counts: Record<string, number> = {};
  function visit(node: any, parent: any, page: string) {
    if (node.type === "CANVAS") page = node.name;
    all.set(node.id, { node, parent, page });
    counts[node.type] = (counts[node.type] ?? 0) + 1;
    let kind = "";
    if (node.type === "COMPONENT_SET") kind = "component-set";
    else if (node.type === "COMPONENT") kind = parent?.type === "COMPONENT_SET" ? "variant" : "component";
    else if (node.type === "FRAME" && ["CANVAS", "SECTION"].includes(parent?.type)) kind = "template";
    else if (["SHAPE_WITH_TEXT", "CONNECTOR", "SECTION"].includes(node.type)) kind = "flowchart-source";
    if (kind) candidates.push({ id: node.id, label: node.name || node.id, kind, page });
    (node.children ?? []).forEach((c: any) => visit(c, node, page));
  }
  visit(document, undefined, "");
  return { all, candidates, counts };
}
const factKeys = ["layoutMode", "layoutWrap", "itemSpacing", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom",
  "constraints", "componentProperties", "componentPropertyDefinitions", "boundVariables", "styles", "fills", "strokes",
  "strokeWeight", "cornerRadius", "opacity", "visible", "rotation", "reactions", "style", "description", "characters", "shapeType"];
export function structure(node: any): StructureNode {
  return {
    id: node.id, type: node.type, name: node.name ?? "", text: node.characters ?? node.text?.characters,
    componentId: node.componentId, bounds: node.absoluteBoundingBox,
    properties: Object.fromEntries(factKeys.filter(k => node[k] !== undefined).map(k => [k, node[k]])),
    children: (node.children ?? []).map(structure),
  };
}
export function proposeLogic(asset: KnowledgeAsset, root: StructureNode, domain: string): LogicAssertion {
  const texts: string[] = [];
  const types = new Set<string>();
  let hasState = false;
  function walk(n: StructureNode) {
    types.add(n.type);
    if (n.text) texts.push(n.text);
    if (n.properties.description) texts.push(String(n.properties.description));
    if (n.properties.componentProperties || n.properties.componentPropertyDefinitions) hasState = true;
    n.children.forEach(walk);
  }
  walk(root);
  // Labels/descriptions inside the structure are supporting evidence, never a name-only match.
  const text = texts.join(" ").toLowerCase();
  const purposes = new Set<string>();
  const roles: string[] = [];
  const patterns: string[] = [];
  if (domain === "ui") {
    if (/\b(submit|continue|save|cancel|publish|update|sign up|log in)\b/.test(text)) purposes.add("action");
    if (/\b(password|email|search by|first name)\b/.test(text)) purposes.add("input");
    if (/\b(next|previous|home|table of contents|categories)\b/.test(text)) purposes.add("navigation");
    if (/\b(summary|chapter|contributors|outline)\b/.test(text)) purposes.add("content display");
    if (hasState && /selected|checked/i.test(JSON.stringify(root.properties))) purposes.add("selection");
    if (/\b(error|success|loading|warning)\b/.test(text)) purposes.add("feedback/status");
    if (/\b(rows|columns|total|table)\b/.test(text)) purposes.add("data display");
    if (root.children.length > 1) purposes.add("layout/containment");
    if (/chapter/.test(text) && /table of contents/.test(text)) { roles.push("textbook-reading"); patterns.push("reader-with-contents-navigation"); }
    if (/publish/.test(text)) roles.push("publishing-control");
    if (/password/.test(text) && /email/.test(text)) patterns.push("form");
    if (/settings/.test(text)) patterns.push("settings");
    if (/dashboard/.test(text)) patterns.push("dashboard");
    if (/summary/.test(text)) patterns.push("list/detail");
    if (purposes.has("navigation") && root.children.length > 1) patterns.push("navigation-layout");
  } else {
    const shape = root.properties.shapeType;
    if (root.type === "SHAPE_WITH_TEXT" && shape === "DIAMOND") { purposes.add("decision"); roles.push("decision"); patterns.push("branch"); }
    if (root.type === "SHAPE_WITH_TEXT" && /\btask\b/.test(text)) { purposes.add("process"); roles.push("task"); }
    if (root.type === "CONNECTOR") { purposes.add("branch"); roles.push("flow"); }
    if (root.type === "SECTION") { purposes.add("layout/containment"); roles.push("lane"); patterns.push("lane"); }
  }
  return {
    id: `logic.${asset.id}`, assetId: asset.id, purposes: [...purposes], roles,
    structure: patterns, atomicLevel: asset.kind === "template" ? "template" : "unknown",
    tier: "unknown", tierRationale: "UI complexity and atomic level do not determine the visual emphasis tier. Reviewer evidence is required.",
    axes: Object.fromEntries(["a1", "a2", "a3", "a4", "a5"].map(axis => [axis, {
      value: "unknown", rationale: ({
        a1: "Source geometry is factual; shape alone does not establish semantic role.",
        a2: "Source fills may reflect branding, not semantic encoding.",
        a3: "Physical bounds do not establish relative semantic consequence.",
        a4: "Source strokes do not establish relationship or state semantics.",
        a5: "Source text is retained; label-density eligibility requires context.",
      } as Record<string, string>)[axis],
    }])),
    rationale: purposes.size ? "Proposed from nested text/description and structure; behavior is not verified. Review before reuse." : "Insufficient semantic evidence; meaning remains unresolved.",
    confidence: purposes.size ? 0.45 : 0, status: purposes.size ? "proposed" : "unresolved", evidence: asset.evidence,
  };
}
export function mergeAsset(store: KnowledgeStore, source: KnowledgeSource, candidate: {id: string; label: string; kind: string; page: string}, node: any, parent: any, evidence: Evidence) {
  const id = assetId(source.fileKey, node.id);
  const root = structure(node);
  const fingerprint = createHash("sha256").update(JSON.stringify(root)).digest("hex");
  const previous = store.assets.find(a => a.id === id);
  const asset: KnowledgeAsset = { id, sourceId: source.id, nodeId: node.id, label: candidate.label, kind: candidate.kind, page: candidate.page, evidence, fingerprint, present: true, preview: undefined, previewError: undefined };
  if (previous) {
    if (previous.fingerprint !== fingerprint) {
      store.history.push({ at: new Date().toISOString(), targetId: id, action: "source-change", before: structuredClone(previous), after: structuredClone(asset), note: "Original snapshot retained; interpretations preserved for re-review." });
      const conflictId = `${id}.${evidence.version}`;
      if (!store.conflicts.some(c => c.id === conflictId)) store.conflicts.push({ id: conflictId, assetId: id, previousVersion: previous.evidence.version, currentVersion: evidence.version, reason: "Source structure changed; preserved human interpretations require re-review.", resolved: false });
      store.assertions.filter(a => a.assetId === id).forEach(a => { if (a.status === "approved") a.status = "needs-review"; });
      store.rules.filter(r => r.assetId === id).forEach(r => { if (r.status === "approved") r.status = "needs-review"; });
      store.relationships.filter(r => r.from === id || r.to === id).forEach(r => { if (r.status === "approved") r.status = "needs-review"; });
    } else {
      asset.preview = previous.preview;
      store.assertions.filter(a => a.assetId === id).forEach(a => { a.evidence = evidence; });
      store.rules.filter(r => r.assetId === id).forEach(r => { r.evidence = evidence; });
      store.relationships.filter(r => r.from === id).forEach(r => { r.evidence = evidence; });
    }
    Object.assign(previous, asset);
  } else {
    store.assets.push(asset);
    store.assertions.push(proposeLogic(asset, root, source.domain));
  }
  const unsupported = validateStructure(root);
  const definition = { id: `definition.${id}`, assetId: id, root, renderer: unsupported.length ? "source-backed-candidate" as const : "schematic-ui" as const, unsupported };
  const oldDef = store.definitions.find(d => d.assetId === id);
  if (oldDef) Object.assign(oldDef, definition); else store.definitions.push(definition);
  function relation(from: string, to: string, type: "variant-of" | "part-of" | "instance-of") {
    const rid = `${type}.${from}.${to}`;
    if (!store.relationships.some(r => r.id === rid)) store.relationships.push({ id: rid, from, to, type, status: "proposed", rationale: "Observed source-tree relationship; target may remain an unimported source node.", evidence });
  }
  if (parent) relation(id, assetId(source.fileKey, parent.id), parent.type === "COMPONENT_SET" ? "variant-of" : "part-of");
  function instances(n: StructureNode) {
    if (n.componentId) relation(assetId(source.fileKey, n.id), assetId(source.fileKey, n.componentId), "instance-of");
    n.children.forEach(instances);
  }
  instances(root);
  return previous ?? asset;
}
