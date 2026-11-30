import { randomUUID } from "node:crypto";
import type { ImportJob } from "@workspace/wireframe-librarian";
import { editKnowledge, readKnowledge } from "./knowledge-store";
import { figmaRead, saveEvidence, readEvidence, cachePreview, FigmaRateLimit } from "./figma-evidence";
import { assetId, parseFigmaUrl, inventory, mergeAsset } from "./figma-structure";
import { logger } from "./logger";

const running = new Set<string>();
export async function startImport(url: string, domain: "ui" | "flowchart") {
  const parsed = parseFigmaUrl(url);
  const job = await editKnowledge(store => {
    const sourceId = `figma.${parsed.fileKey}`;
    if (store.jobs.some(j => j.sourceId === sourceId && running.has(j.id))) throw new Error("This source already has a running import");
    if (!store.sources.some(s => s.id === sourceId)) store.sources.push({
      id: sourceId, ...parsed, label: parsed.fileKey, domain,
      status: "pending", attribution: parsed.url,
      permissions: "Accessible through the configured Figma account. Access does not grant redistribution rights; original license applies.",
      pages: [], coverage: {},
    });
    const result: ImportJob = { id: randomUUID(), sourceId, status: "pending", progress: "Waiting to fetch complete document", selectedIds: [], importedIds: [], candidates: [] };
    store.jobs.push(result);
    return result;
  });
  return job;
}
export async function runImport(id: string, selectedIds: string[] = []) {
  if (running.has(id)) throw new Error("Import is already running");
  running.add(id);
  try {
    let store = await readKnowledge();
    const job = store.jobs.find(j => j.id === id);
    if (!job) throw new Error("Unknown import job");
    const source = store.sources.find(s => s.id === job.sourceId)!;
    if (store.jobs.some(j => j.sourceId === source.id && j.id !== id && running.has(j.id))) throw new Error("Source is busy");
    // Cached documents remain importable during Figma's preview rate limit.
    if (!job.snapshot && job.retryAt && Date.parse(job.retryAt) > Date.now()) throw new FigmaRateLimit(job.retryAt);
    if (!job.snapshot) {
      await editKnowledge(s => { const j = s.jobs.find(j => j.id === id)!; j.status = "fetching"; j.error = undefined; j.progress = "Fetching all pages and nested nodes"; });
      const document = await figmaRead(`/files/${source.fileKey}`);
      const snapshot = await saveEvidence(Buffer.from(JSON.stringify(document)), "application/json");
      const found = inventory(document.document);
      await editKnowledge(s => {
        const j = s.jobs.find(j => j.id === id)!;
        j.snapshot = snapshot; j.version = String(document.version); j.candidates = found.candidates;
        j.status = "preview"; j.progress = `${found.candidates.length} candidates across ${document.document.children.length} pages; select what to import`;
        j.retryAt = undefined;
        const src = s.sources.find(src => src.id === source.id)!;
        Object.assign(src, { label: document.name, version: String(document.version), snapshot, status: "accessible", error: undefined,
          pages: document.document.children.map((p: any) => ({ id: p.id, name: p.name })), coverage: found.counts });
        // Reconcile every previously imported asset, even if it is not selected
        // for this import. Stale approvals must not survive an unselected change.
        for (const a of s.assets.filter(a => a.sourceId === source.id)) {
          const item = found.all.get(a.nodeId);
          if (item) mergeAsset(s, src, found.candidates.find(c => c.id === a.nodeId) ?? {
            id: a.nodeId, label: item.node.name, kind: a.kind, page: item.page,
          }, item.node, item.parent, { sourceId: source.id, nodeId: a.nodeId, version: String(document.version), snapshot });
        }
        for (const a of s.assets.filter(a => a.sourceId === source.id && !found.all.has(a.nodeId))) {
          a.present = false;
          if (!s.conflicts.some(c => c.assetId === a.id && c.currentVersion === String(document.version))) s.conflicts.push({
            id: `${a.id}.${document.version}.missing`, assetId: a.id, previousVersion: a.evidence.version, currentVersion: String(document.version),
            reason: "Node missing from latest source. Retained with original definition and human decisions.", resolved: false,
          });
        }
      });
      return;
    }
    if (source.version !== job.version) {
      throw new Error("This import job is historical. Open the latest source import to select current assets.");
    }
    if (selectedIds.length) {
      const allowed = new Set(job.candidates.map(c => c.id));
      if (selectedIds.some(id => !allowed.has(id))) throw new Error("Selection includes unknown candidates");
      await editKnowledge(s => {
        const j = s.jobs.find(j => j.id === id)!;
        j.selectedIds = [...new Set([...j.selectedIds, ...selectedIds])];
      });
    }
    store = await readKnowledge();
    const currentJob = store.jobs.find(j => j.id === id)!;
    if (!currentJob.selectedIds.length) return;
    const raw = JSON.parse((await readEvidence(job.snapshot)).toString());
    const found = inventory(raw.document);
    await editKnowledge(s => {
      const j = s.jobs.find(j => j.id === id)!;
      j.status = "importing"; j.error = undefined; j.retryAt = undefined;
    });
    // Explicit resume of a completed job retries only missing preview evidence.
    // Structure and human decisions are not touched.
    if (currentJob.status === "complete" && !selectedIds.length) {
      for (const a of store.assets.filter(a => a.sourceId === source.id && currentJob.importedIds.includes(a.nodeId) && !a.preview)) {
        try {
          if (currentJob.retryAt && Date.parse(currentJob.retryAt) > Date.now()) throw new FigmaRateLimit(currentJob.retryAt);
          const preview = await cachePreview(source.fileKey, a.nodeId);
          await editKnowledge(s => { const asset = s.assets.find(x => x.id === a.id)!; asset.preview = preview; asset.previewError = undefined; });
        } catch (e) {
          if (e instanceof FigmaRateLimit) {
            currentJob.retryAt = e.retryAt;
            await editKnowledge(s => { s.jobs.find(j => j.id === id)!.retryAt = e.retryAt; });
          }
          await editKnowledge(s => { s.assets.find(x => x.id === a.id)!.previewError = e instanceof Error ? e.message : "Preview unavailable"; });
        }
      }
    }
    for (const nodeId of currentJob.selectedIds.filter(n => !currentJob.importedIds.includes(n))) {
      const item = found.all.get(nodeId);
      if (!item) throw new Error(`Node ${nodeId} missing from snapshot`);
      const candidate = currentJob.candidates.find(c => c.id === nodeId)!;
      const cachedPreview = await editKnowledge(s => {
        const src = s.sources.find(src => src.id === source.id)!;
        if (src.version !== job.version) throw new Error("Source version changed; use the latest import job");
        const asset = mergeAsset(s, src, candidate, item.node, item.parent, { sourceId: source.id, nodeId, version: job.version!, snapshot: job.snapshot! });
        s.jobs.find(j => j.id === id)!.progress = `Importing ${candidate.label}`;
        return asset.preview;
      });
      let preview: string | undefined = cachedPreview;
      let previewError: string | undefined;
      try {
        if (!cachedPreview) {
          if (currentJob.retryAt && Date.parse(currentJob.retryAt) > Date.now()) throw new FigmaRateLimit(currentJob.retryAt);
          preview = await cachePreview(source.fileKey, nodeId);
        }
      }
      catch (e) {
        if (e instanceof FigmaRateLimit) {
          currentJob.retryAt = e.retryAt;
          await editKnowledge(s => { s.jobs.find(j => j.id === id)!.retryAt = e.retryAt; });
        }
        previewError = e instanceof Error ? e.message : "Preview unavailable";
      }
      await editKnowledge(s => {
        const a = s.assets.find(a => a.id === assetId(source.fileKey, nodeId))!;
        a.preview = preview; a.previewError = previewError;
        s.jobs.find(j => j.id === id)!.importedIds.push(nodeId);
      });
    }
    await editKnowledge(s => {
      const j = s.jobs.find(j => j.id === id)!;
      const missing = s.assets.filter(a => a.sourceId === source.id && j.selectedIds.includes(a.nodeId) && !a.preview).length;
      j.status = "complete"; j.progress = `Imported ${j.importedIds.length} selected candidates; ${missing} previews unavailable. Unselected candidates remain in the source inventory.`;
    });
  } catch (e) {
    await editKnowledge(s => {
      const j = s.jobs.find(j => j.id === id);
      if (!j) return;
      j.status = "error"; j.error = e instanceof Error ? e.message : "Import failed";
      j.progress = "Saved progress; resume after resolving the error";
      if (e instanceof FigmaRateLimit) j.retryAt = e.retryAt;
      const src = s.sources.find(src => src.id === j.sourceId)!;
      src.error = j.error;
      if (!j.snapshot) src.status = "pending";
    });
    logger.warn({ jobId: id, message: e instanceof Error ? e.message : "Import failed" }, "Figma import paused");
  } finally { running.delete(id); }
}
