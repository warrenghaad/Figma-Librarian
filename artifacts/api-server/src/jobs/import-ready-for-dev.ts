/**
 * Scheduled job: import what Sami marked "Ready for dev" in Figma Dev Mode
 * into the Librarian registry (Supabase when SUPABASE_DB_URL is set).
 *
 * Runs one pass and exits, for a Replit Scheduled Deployment:
 *   node --enable-source-maps artifacts/api-server/dist/import-ready-for-dev.mjs
 * Needs FIGMA_ACCESS_TOKEN and READY_FOR_DEV_FILES (the Figma files to watch).
 * A file is skipped when nothing in it is marked, or when everything marked is
 * already in the registry at the file's current version.
 */
import { figmaRead, readEvidence } from "../lib/figma-evidence";
import { readyForDevNodes, READY_FOR_DEV_DEPTH } from "../lib/acquisition/ready-for-dev";
import { readKnowledge } from "../lib/knowledge-store";
import { startImport, runImport } from "../lib/knowledge-import";
import { logger } from "../lib/logger";
import fs from "node:fs/promises";
import path from "node:path";
import { findManifestPath } from "../lib/manifest";
import { WATCH_LIST_FILE } from "../lib/acquisition/discovery";
import { configuredFiles, notYetImported, candidatesToSelect } from "./ready-for-dev-plan";

async function importFile(fileKey: string, domain: "ui" | "flowchart") {
  const outline = await figmaRead(`/files/${fileKey}?depth=${READY_FOR_DEV_DEPTH}`);
  const version = String(outline.version);
  const ready = readyForDevNodes(outline.document);
  if (!ready.length) return { fileKey, name: outline.name, ready: 0, imported: 0, note: "Nothing marked Ready for dev" };

  const store = await readKnowledge();
  const sourceId = `figma.${fileKey}`;
  const importedAtVersion = new Set(store.assets.filter(a => a.sourceId === sourceId && a.present && a.evidence.version === version).map(a => a.nodeId));
  const todo = notYetImported(ready, importedAtVersion);
  if (!todo.length) return { fileKey, name: outline.name, ready: ready.length, imported: 0, note: "Already up to date" };

  // Fetch the whole file once (job moves to "preview" with its candidates).
  const url = `https://www.figma.com/${domain === "flowchart" ? "board" : "design"}/${fileKey}`;
  const job = await startImport(url, domain);
  await runImport(job.id);
  const fetched = (await readKnowledge()).jobs.find(j => j.id === job.id);
  if (!fetched || fetched.status !== "preview" || !fetched.snapshot) {
    throw new Error(fetched?.error ?? `Import job stopped at ${fetched?.status ?? "unknown"}`);
  }
  const raw = JSON.parse((await readEvidence(fetched.snapshot)).toString());
  const selected = candidatesToSelect(raw.document, todo.map(n => n.id));
  if (!selected.length) return { fileKey, name: outline.name, ready: ready.length, imported: 0, note: "Marked nodes hold nothing importable" };

  await runImport(job.id, selected);
  const done = (await readKnowledge()).jobs.find(j => j.id === job.id);
  if (done?.status !== "complete") throw new Error(done?.error ?? "Import did not complete");
  return { fileKey, name: outline.name, ready: ready.length, imported: done.importedIds.length, note: done.progress };
}

async function main() {
  if (!process.env.FIGMA_ACCESS_TOKEN) throw new Error("FIGMA_ACCESS_TOKEN is not set");
  const listed = await fs.readFile(path.join(path.dirname(findManifestPath()), WATCH_LIST_FILE), "utf8").catch(() => "");
  const files = configuredFiles(`${process.env.READY_FOR_DEV_FILES ?? ""}\n${listed.split("\n").map(l => l.replace(/#.*$/, "")).join("\n")}`);
  if (!files.length) throw new Error(`No files to watch: list Figma links in docs/wireframe-library/${WATCH_LIST_FILE} or READY_FOR_DEV_FILES`);
  let failed = 0;
  for (const { fileKey, domain } of files) {
    try { logger.info(await importFile(fileKey, domain), "Ready-for-dev import"); }
    catch (e) { failed++; logger.error({ fileKey, err: e instanceof Error ? e.message : String(e) }, "Ready-for-dev import failed"); }
  }
  return failed;
}

main().then(failed => process.exit(failed ? 1 : 0), e => {
  logger.error({ err: e instanceof Error ? e.message : String(e) }, "Ready-for-dev import could not start");
  process.exit(1);
});
