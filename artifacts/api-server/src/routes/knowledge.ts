import { Router, type IRouter } from "express";
import { StartKnowledgeImportBody, AdvanceKnowledgeImportBody, ReviewKnowledgeBody, LookupKnowledgeBody } from "@workspace/api-zod";
import { semanticLookup } from "@workspace/wireframe-librarian";
import { readKnowledge, editKnowledge } from "../lib/knowledge-store";
import { startImport, runImport } from "../lib/knowledge-import";
import { reviewKnowledge } from "../lib/knowledge-review";
import { readEvidence } from "../lib/figma-evidence";
import { assertManifestWriteAllowed } from "../lib/promotion";

const router: IRouter = Router();
// This extends the existing development-only, same-origin manifest editor.
router.use("/librarian/knowledge", (req, res, next) => {
  try {
    assertManifestWriteAllowed();
    if (req.method !== "GET") {
      const origin = req.get("origin");
      if (!origin || new URL(origin).host !== req.get("host")) throw new Error("Knowledge edits must come from this workspace");
    }
    next();
  } catch (e) { res.status(403).json({ message: e instanceof Error ? e.message : "Read-only workspace" }); }
});
router.get("/librarian/knowledge", async (_req, res) => {
  const { definitions: _definitions, ...index } = await readKnowledge();
  res.json(index);
});
router.get("/librarian/knowledge/asset/:id", async (req, res) => {
  const s = await readKnowledge();
  const asset = s.assets.find(a => a.id === req.params.id);
  if (!asset) { res.status(404).json({ message: "Unknown asset" }); return; }
  res.json({ asset, definition: s.definitions.find(d => d.assetId === asset.id),
    assertion: s.assertions.find(a => a.assetId === asset.id),
    relationships: s.relationships.filter(r => r.from === asset.id || r.to === asset.id),
    rules: s.rules.filter(r => r.assetId === asset.id),
    history: s.history.filter(h => h.targetId.includes(asset.id) || s.rules.some(r => r.id === h.targetId && r.assetId === asset.id)),
    conflicts: s.conflicts.filter(c => c.assetId === asset.id) });
});
router.post("/librarian/knowledge/import", async (req, res) => {
  const parsed = StartKnowledgeImportBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.message }); return; }
  try {
    const job = await startImport(parsed.data.url, parsed.data.domain);
    res.status(202).json(job);
    void runImport(job.id).catch(e => req.log.error({ err: e }, "Import persistence failed"));
  } catch (e) { res.status(400).json({ message: e instanceof Error ? e.message : "Import failed" }); }
});
router.post("/librarian/knowledge/import/:id", async (req, res) => {
  const parsed = AdvanceKnowledgeImportBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.message }); return; }
  const s = await readKnowledge();
  const job = s.jobs.find(j => j.id === req.params.id);
  if (!job) { res.status(404).json({ message: "Unknown job" }); return; }
  if (parsed.data.selectedIds.some(id => !job.candidates.some(c => c.id === id))) { res.status(400).json({ message: "Unknown candidate selection" }); return; }
  res.status(202).json(job);
  void runImport(job.id, parsed.data.selectedIds).catch(e => req.log.warn({ err: e }, "Import already running"));
});
router.post("/librarian/knowledge/review", async (req, res) => {
  const parsed = ReviewKnowledgeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.message }); return; }
  try { res.json(await editKnowledge(s => reviewKnowledge(s, parsed.data))); }
  catch (e) { res.status(400).json({ message: e instanceof Error ? e.message : "Review failed" }); }
});
router.post("/librarian/knowledge/lookup", async (req, res) => {
  const parsed = LookupKnowledgeBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ message: parsed.error.message }); return; }
  res.json(semanticLookup(await readKnowledge(), parsed.data.need));
});
router.get("/librarian/knowledge/evidence/:id", async (req, res) => {
  const asset = (await readKnowledge()).assets.find(a => a.id === req.params.id);
  if (!asset?.preview) { res.status(404).json({ message: "No cached preview" }); return; }
  res.setHeader("Cache-Control", "private, max-age=60");
  res.type("png").send(await readEvidence(asset.preview));
});
export default router;
