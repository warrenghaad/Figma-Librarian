/** Versioned knowledge records. Source facts never double as reviewer decisions. */
export const UI_PURPOSES = ["action", "input", "selection", "navigation", "feedback/status", "content display", "data display", "layout/containment"] as const;
export type ReviewStatus = "unresolved" | "proposed" | "approved" | "rejected" | "needs-review";
export interface Evidence { sourceId: string; nodeId: string; version: string; snapshot: string }
export interface StructureNode {
  id: string; type: string; name: string; text?: string; componentId?: string;
  bounds?: { x: number; y: number; width: number; height: number };
  properties: Record<string, unknown>; children: StructureNode[];
}
export interface KnowledgeSource {
  id: string; fileKey: string; url: string; label: string; domain: "ui" | "flowchart";
  entryNode?: string; version?: string; snapshot?: string; status: string; error?: string;
  attribution: string; permissions: string; pages: { id: string; name: string }[];
  coverage: Record<string, number>;
}
export interface KnowledgeAsset {
  id: string; sourceId: string; nodeId: string; label: string; kind: string; page: string;
  evidence: Evidence; fingerprint: string; present: boolean; preview?: string; previewError?: string;
}
export interface LogicAssertion {
  id: string; assetId: string; purposes: string[]; roles: string[]; structure: string[];
  atomicLevel: "atom" | "molecule" | "organism" | "template" | "unknown";
  tier: number | "unknown" | "not-applicable"; tierRationale: string;
  axes: Record<string, { value: number | "unknown" | "not-applicable"; rationale: string }>;
  rationale: string; confidence: number; status: ReviewStatus; evidence: Evidence;
}
export interface KnowledgeRelationship {
  id: string; from: string; to: string;
  type: "instance-of" | "variant-of" | "part-of" | "implements-role" | "alternative-to" | "composed-of";
  status: ReviewStatus; rationale: string; evidence: Evidence;
}
export interface KnowledgeDefinition {
  id: string; assetId: string; root: StructureNode;
  renderer: "schematic-ui" | "source-backed-candidate"; unsupported: string[];
}
export interface SelectionRule {
  id: string; assetId: string; need: string; assertionId: string; relationshipIds: string[];
  status: ReviewStatus; rationale: string; evidence: Evidence;
}
export interface ImportJob {
  id: string; sourceId: string; status: "pending" | "fetching" | "preview" | "importing" | "complete" | "error";
  progress: string; error?: string; retryAt?: string; snapshot?: string; version?: string;
  selectedIds: string[]; importedIds: string[]; candidates: { id: string; label: string; kind: string; page: string }[];
}
export interface KnowledgeStore {
  schemaVersion: 1; sources: KnowledgeSource[]; assets: KnowledgeAsset[];
  assertions: LogicAssertion[]; relationships: KnowledgeRelationship[]; definitions: KnowledgeDefinition[];
  rules: SelectionRule[]; jobs: ImportJob[];
  history: { at: string; targetId: string; action: string; before: unknown; after: unknown; note: string }[];
  conflicts: { id: string; assetId: string; previousVersion: string; currentVersion: string; reason: string; resolved: boolean }[];
}
export const emptyKnowledge = (): KnowledgeStore => ({
  schemaVersion: 1, sources: [], assets: [], assertions: [], relationships: [], definitions: [], rules: [], jobs: [], history: [], conflicts: [],
});
export function validateStructure(root: StructureNode): string[] {
  const errors = new Set<string>();
  const seen = new Set<string>();
  const visit = (n: StructureNode, depth: number) => {
    if (depth > 40 || seen.has(n.id)) { errors.add("Cyclic, duplicate or excessively deep structure"); return; }
    seen.add(n.id);
    if (!["FRAME", "GROUP", "COMPONENT", "COMPONENT_SET", "INSTANCE", "RECTANGLE", "TEXT"].includes(n.type)) errors.add(`Unsupported ${n.type}`);
    if (!n.bounds || Object.values(n.bounds).some(v => !Number.isFinite(v)) || n.bounds.width < 0 || n.bounds.height < 0) errors.add("Missing or invalid bounds");
    if (Array.isArray(n.properties.fills) && n.properties.fills.some((f: any) => f.type !== "SOLID")) errors.add("Non-solid fills require source preview");
    if (n.properties.rotation) errors.add("Rotation requires source preview");
    n.children.forEach(c => visit(c, depth + 1));
  };
  visit(root, 0);
  return [...errors];
}
export function semanticLookup(store: KnowledgeStore, need: string) {
  const normalized = need.trim().toLowerCase();
  const candidates = store.rules.filter(r => r.status === "approved" && r.need.toLowerCase() === normalized).filter(r => {
    const a = store.assets.find(a => a.id === r.assetId);
    return a?.present && a.evidence.version === r.evidence.version &&
      store.sources.some(s => s.id === a.sourceId && s.version === a.evidence.version) &&
      store.assertions.some(x => x.id === r.assertionId && x.status === "approved" && x.evidence.version === a.evidence.version) &&
      r.relationshipIds.every(id => store.relationships.some(x => x.id === id && x.status === "approved" && x.evidence.version === a.evidence.version)) &&
      !store.conflicts.some(c => c.assetId === r.assetId && !c.resolved);
  }).slice(0, 50).map(r => ({
    rule: r, asset: store.assets.find(a => a.id === r.assetId)!,
    visualSettings: store.assertions.find(a => a.id === r.assertionId)!,
  }));
  return { status: candidates.length === 0 ? "unresolved" : candidates.length > 1 ? "alternatives" : "resolved", candidates };
}
