import { randomUUID } from "node:crypto";
import type { KnowledgeStore, ReviewStatus } from "@workspace/wireframe-librarian";

export interface ReviewInput {
  targetId: string; targetType: "assertion" | "relationship" | "rule";
  action: "approve" | "reject" | "correct" | "re-review"; note: string;
  purposes?: string[]; roles?: string[]; need?: string; relatedAssetId?: string;
  relationshipType?: "instance-of" | "variant-of" | "part-of" | "implements-role" | "alternative-to" | "composed-of";
  tier?: number; axes?: Record<string, number>;
}
export function reviewKnowledge(store: KnowledgeStore, input: ReviewInput) {
  const records = input.targetType === "assertion" ? store.assertions : input.targetType === "relationship" ? store.relationships : store.rules;
  const record = records.find(r => r.id === input.targetId);
  if (!record) throw new Error("Unknown review target");
  const asset = store.assets.find(a => a.id === ("assetId" in record ? record.assetId : record.from));
  if (!asset || !asset.evidence.snapshot) throw new Error("Missing imported source evidence");
  if (input.action === "approve" && !asset.present) throw new Error("Cannot approve a missing source asset");
  const source = store.sources.find(s => s.id === asset.sourceId);
  if (input.action === "approve" && (!source?.version || source.version !== asset.evidence.version)) {
    throw new Error("Cannot approve historical evidence; import the current source version first");
  }
  const before = structuredClone(record);
  const status: ReviewStatus = { approve: "approved", reject: "rejected", correct: "proposed", "re-review": "needs-review" }[input.action] as ReviewStatus;
  if (input.targetType === "assertion") {
    const assertion = store.assertions.find(a => a.id === record.id)!;
    if (input.purposes) assertion.purposes = [...new Set(input.purposes.map(s => s.trim()).filter(Boolean))];
    if (input.roles) assertion.roles = [...new Set(input.roles.map(s => s.trim()).filter(Boolean))];
    if (input.tier) { assertion.tier = input.tier; assertion.tierRationale = input.note; }
    if (input.axes) for (const [axis, value] of Object.entries(input.axes)) {
      if (!["a1", "a2", "a3", "a4", "a5"].includes(axis) || !Number.isInteger(value) || value < 0 || value > 4) throw new Error("Invalid visual axis");
      assertion.axes[axis] = { value, rationale: input.note };
    }
    if (typeof assertion.tier === "number" && Object.values(assertion.axes).some(a => typeof a.value === "number" && a.value > (assertion.tier as number))) throw new Error("Axis exceeds proposed tier");
    if (status === "approved" && !assertion.roles.length && !assertion.purposes.length) throw new Error("Correct unresolved semantics before approval");
    if (input.relatedAssetId) {
      const target = store.assets.find(a => a.id === input.relatedAssetId);
      if (!target || !input.relationshipType) throw new Error("Select an imported related asset and relationship type");
      const relationshipId = `${input.relationshipType}.${asset.id}.${target.id}`;
      if (!store.relationships.some(r => r.id === relationshipId)) store.relationships.push({
        id: relationshipId, from: asset.id, to: target.id, type: input.relationshipType,
        status: "proposed", rationale: input.note, evidence: asset.evidence,
      });
    }
    if (status !== "approved") store.rules.filter(r => r.assertionId === assertion.id && r.status === "approved").forEach(r => { r.status = "needs-review"; });
    if (status === "approved" && input.need) {
      const need = input.need.trim().toLowerCase();
      const rule = store.rules.find(r => r.assetId === asset.id && r.need === need);
      const values = { assetId: asset.id, need, assertionId: assertion.id,
        relationshipIds: store.relationships.filter(r => r.from === asset.id && r.status === "approved").map(r => r.id),
        status: "approved" as const, rationale: input.note, evidence: asset.evidence };
      if (rule) Object.assign(rule, values); else store.rules.push({ id: `rule.${randomUUID()}`, ...values });
    }
    // Approval is guarded above by the latest source version and presence.
    // Reviewing that current evidence supersedes every earlier conflict for
    // this asset, including a removal followed by restoration. Keep the records
    // as history rather than letting an obsolete version block lookup forever.
    if (status === "approved") store.conflicts.filter(c => c.assetId === asset.id).forEach(c => { c.resolved = true; });
  }
  if (input.targetType === "rule" && status === "approved") {
    const rule = store.rules.find(r => r.id === record.id)!;
    if (!store.assertions.some(a => a.id === rule.assertionId && a.status === "approved" && a.evidence.version === asset.evidence.version)) throw new Error("Approve the current assertion first");
    if (rule.relationshipIds.some(id => !store.relationships.some(r => r.id === id && r.status === "approved"))) throw new Error("Approve supporting relationships first");
  }
  record.status = status;
  record.rationale = input.note;
  if (status === "approved") record.evidence = asset.evidence;
  store.history.push({ at: new Date().toISOString(), targetId: record.id, action: input.action, before, after: structuredClone(record), note: input.note });
  return record;
}
