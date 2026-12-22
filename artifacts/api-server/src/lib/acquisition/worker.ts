import { sql } from "drizzle-orm";
import { db } from "@workspace/db";
import { figmaRead, saveEvidence, readEvidence, FigmaRateLimit, FigmaHttpError, figmaBackoffUntil, startSpacingFor } from "../figma-evidence";
import { inventory } from "../figma-structure";
import { logger } from "../logger";
import { ensureDiscoveryQueries, runDiscoveryStep, seedKnownSources, seedConfiguredFiles, githubDiscoveryEnabled } from "./discovery";
import { acquisitionScope, assembleDocument, readyForDevNodes, READY_FOR_DEV_DEPTH, NOTHING_READY_RECHECK_MS } from "./ready-for-dev";

/**
 * Continuous acquisition queue.
 *  - One discovery loop finds new Figma files (GitHub code search + project seeds).
 *  - Several download workers run in parallel. Each claims a different unit of
 *    work (a file outline or one page of a file) with SKIP LOCKED, so different
 *    parts of different files download at the same time.
 *  - ACQUISITION_SCOPE=ready-for-dev downloads only frames and sections
 *    marked Ready for dev in Dev Mode, instead of whole pages.
 *  - When every page of a file is stored, the file is assembled into one
 *    immutable snapshot and inventoried.
 * All Figma calls share one limiter; 429 responses pause every worker.
 */
const MAX_ATTEMPTS = 5;
const WORKERS = Math.max(1, Number(process.env.ACQUISITION_WORKERS ?? 3) || 3);
const DISCOVERY_INTERVAL_MS = 8_000; // GitHub code search allows ~10 requests/minute
let started = false;
let paused = process.env.ACQUISITION_PAUSED === "true";

export const acquisitionEnabled = () => process.env.NODE_ENV !== "production" && process.env.ACQUISITION_AUTOSTART !== "off";
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 300);

function retryAt(e: unknown, attempts: number) {
  if (e instanceof FigmaRateLimit) return new Date(e.retryAt);
  return new Date(Date.now() + Math.min(60, 2 ** attempts) * 60_000);
}
/** 400/403/404 mean the file is private, deleted or not a design file. */
const unavailable = (e: unknown) => e instanceof FigmaHttpError && [400, 403, 404].includes(e.status);

async function claimPart() {
  const { rows } = await db.execute(sql`UPDATE acquisition_parts SET status = 'running', attempts = attempts + 1, updated_at = now()
    WHERE id = (SELECT id FROM acquisition_parts WHERE status = 'queued' AND (next_attempt_at IS NULL OR next_attempt_at <= now())
      ORDER BY id FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`);
  return rows[0] as any | undefined;
}
async function claimSource() {
  const { rows } = await db.execute(sql`UPDATE acquisition_sources SET status = 'outlining', attempts = attempts + 1, updated_at = now()
    WHERE file_key = (SELECT file_key FROM acquisition_sources WHERE status = 'discovered' AND (next_attempt_at IS NULL OR next_attempt_at <= now())
      ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1) RETURNING *`);
  return rows[0] as any | undefined;
}

/**
 * Step 1: list the parts to download, plus the file version (cheap).
 * Scope "all": one part per page. Scope "ready-for-dev": one part per frame or
 * section marked Ready for dev; a file with none is checked again later.
 */
async function outline(src: any) {
  try {
    const scope = acquisitionScope();
    const doc = await figmaRead(`/files/${src.file_key}?depth=${scope === "ready-for-dev" ? READY_FOR_DEV_DEPTH : 1}`);
    const pages = scope === "ready-for-dev"
      ? readyForDevNodes(doc.document).map(n => ({ id: n.id, name: n.pageName }))
      : (doc.document?.children ?? []) as { id: string; name: string }[];
    if (scope === "ready-for-dev" && pages.length === 0) {
      await db.execute(sql`UPDATE acquisition_sources SET status = 'discovered', name = ${doc.name}, attempts = 0,
        last_error = 'Nothing marked Ready for dev yet', next_attempt_at = ${new Date(Date.now() + NOTHING_READY_RECHECK_MS)}, updated_at = now()
        WHERE file_key = ${src.file_key}`);
      return;
    }
    await db.transaction(async tx => {
      await tx.execute(sql`DELETE FROM acquisition_parts WHERE file_key = ${src.file_key}`);
      for (const p of pages) await tx.execute(sql`INSERT INTO acquisition_parts (file_key, page_id, page_name) VALUES (${src.file_key}, ${p.id}, ${p.name})`);
      await tx.execute(sql`UPDATE acquisition_sources SET status = ${pages.length ? "downloading" : "ready"}, name = ${doc.name}, version = ${String(doc.version)},
        last_modified = ${doc.lastModified ?? null}, page_count = ${pages.length}, attempts = 0, last_error = NULL, next_attempt_at = NULL, updated_at = now()
        WHERE file_key = ${src.file_key}`);
    });
  } catch (e) {
    const status = unavailable(e) ? "unavailable" : src.attempts >= MAX_ATTEMPTS ? "failed" : "discovered";
    await db.execute(sql`UPDATE acquisition_sources SET status = ${status}, last_error = ${errText(e)},
      next_attempt_at = ${retryAt(e, src.attempts)}, updated_at = now() WHERE file_key = ${src.file_key}`);
  }
}

/** Step 2: one page subtree, stored as its own content-addressed object. */
async function downloadPart(part: any) {
  try {
    const [src] = (await db.execute(sql`SELECT version FROM acquisition_sources WHERE file_key = ${part.file_key}`)).rows as any[];
    const data = await figmaRead(`/files/${part.file_key}/nodes?ids=${encodeURIComponent(part.page_id)}`);
    if (src && String(data.version) !== src.version) {
      // The file changed mid-download: restart it so all pages share one version.
      await db.execute(sql`UPDATE acquisition_sources SET status = 'discovered', next_attempt_at = NULL, updated_at = now() WHERE file_key = ${part.file_key}`);
      await db.execute(sql`DELETE FROM acquisition_parts WHERE file_key = ${part.file_key}`);
      return;
    }
    const page = data.nodes?.[part.page_id]?.document;
    if (!page) throw new Error("Figma returned no page document");
    const ref = await saveEvidence(Buffer.from(JSON.stringify(page)), "application/json");
    let count = 0; const visit = (n: any) => { count++; (n.children ?? []).forEach(visit); }; visit(page);
    await db.execute(sql`UPDATE acquisition_parts SET status = 'done', snapshot_ref = ${ref}, node_count = ${count}, last_error = NULL, updated_at = now() WHERE id = ${part.id}`);
    await assembleIfComplete(part.file_key);
  } catch (e) {
    const status = part.attempts >= MAX_ATTEMPTS && !(e instanceof FigmaRateLimit) ? "failed" : "queued";
    await db.execute(sql`UPDATE acquisition_parts SET status = ${status}, last_error = ${errText(e)}, next_attempt_at = ${retryAt(e, part.attempts)}, updated_at = now() WHERE id = ${part.id}`);
    // A rate limit applies to the file's owning plan: hold its other pages too.
    if (e instanceof FigmaRateLimit) await db.execute(sql`UPDATE acquisition_parts SET next_attempt_at = ${retryAt(e, 0)}
      WHERE file_key = ${part.file_key} AND status = 'queued'`);
    if (status === "failed") await db.execute(sql`UPDATE acquisition_sources SET status = 'failed', last_error = ${`Page ${part.page_name}: ${errText(e)}`}, updated_at = now() WHERE file_key = ${part.file_key}`);
  }
}

/** Step 3: once every page is stored, write the whole-file snapshot. */
async function assembleIfComplete(fileKey: string) {
  const { rows } = await db.execute(sql`UPDATE acquisition_sources SET status = 'assembling', updated_at = now()
    WHERE file_key = ${fileKey} AND status = 'downloading'
      AND NOT EXISTS (SELECT 1 FROM acquisition_parts WHERE file_key = ${fileKey} AND status <> 'done') RETURNING *`);
  const src = rows[0] as any;
  if (!src) return;
  try {
    const parts = (await db.execute(sql`SELECT page_id, page_name, snapshot_ref FROM acquisition_parts WHERE file_key = ${fileKey} ORDER BY id`)).rows as any[];
    const loaded = [];
    for (const p of parts) loaded.push({ pageName: p.page_name as string | null, node: JSON.parse((await readEvidence(p.snapshot_ref)).toString()) });
    const document = assembleDocument(loaded);
    const snapshot = { name: src.name, version: src.version, lastModified: src.last_modified, document };
    const ref = await saveEvidence(Buffer.from(JSON.stringify(snapshot)), "application/json");
    const found = inventory(document);
    await db.execute(sql`UPDATE acquisition_sources SET status = 'ready', snapshot_ref = ${ref}, node_counts = ${JSON.stringify(found.counts)}::jsonb,
      candidate_count = ${found.candidates.length}, last_error = NULL, updated_at = now() WHERE file_key = ${fileKey}`);
    logger.info({ fileKey, name: src.name, candidates: found.candidates.length }, "Acquired Figma file");
  } catch (e) {
    await db.execute(sql`UPDATE acquisition_sources SET status = 'downloading', last_error = ${errText(e)}, updated_at = now() WHERE file_key = ${fileKey}`);
  }
}

async function downloadWorker() {
  for (;;) {
    if (paused) { await sleep(5_000); continue; }
    try {
      const part = await claimPart();
      if (part) { await downloadPart(part); continue; }
      const src = await claimSource();
      if (src) { await outline(src); continue; }
      await sleep(10_000);
    } catch (e) {
      logger.warn({ err: errText(e) }, "Acquisition worker error");
      await sleep(30_000);
    }
  }
}
async function discoveryLoop() {
  for (;;) {
    if (paused) { await sleep(5_000); continue; }
    try { await runDiscoveryStep(); } catch (e) { logger.warn({ err: errText(e) }, "Discovery error"); }
    await sleep(DISCOVERY_INTERVAL_MS);
  }
}

export async function startAcquisition() {
  if (started || !acquisitionEnabled()) return;
  started = true;
  // Work interrupted by a restart goes back to the queue.
  await db.execute(sql`UPDATE acquisition_parts SET status = 'queued' WHERE status = 'running'`);
  await db.execute(sql`UPDATE acquisition_sources SET status = 'discovered' WHERE status = 'outlining'`);
  await db.execute(sql`UPDATE acquisition_sources SET status = 'downloading' WHERE status = 'assembling'`);
  await seedKnownSources();
  await seedConfiguredFiles();
  if (githubDiscoveryEnabled()) await ensureDiscoveryQueries();
  // Pages finished before a restart may still need assembly.
  const pending = (await db.execute(sql`SELECT file_key FROM acquisition_sources WHERE status = 'downloading'`)).rows as any[];
  for (const p of pending) await assembleIfComplete(p.file_key);
  for (let i = 0; i < WORKERS; i++) void downloadWorker();
  if (githubDiscoveryEnabled()) void discoveryLoop();
  logger.info({ workers: WORKERS, scope: acquisitionScope(), githubDiscovery: githubDiscoveryEnabled() }, "Source acquisition started");
}

export const setAcquisitionPaused = (value: boolean) => { paused = value; };

export async function acquisitionStatus() {
  const count = async (table: string) => Object.fromEntries(((await db.execute(sql.raw(`SELECT status, count(*)::int AS n FROM ${table} GROUP BY status`))).rows as any[]).map(r => [r.status, r.n]));
  const discovery = (await db.execute(sql`SELECT query, next_page AS "nextPage", exhausted, found, last_run_at AS "lastRunAt", last_error AS "lastError"
    FROM acquisition_discovery ORDER BY found DESC, query`)).rows;
  const recent = (await db.execute(sql`SELECT file_key AS "fileKey", name, status, page_count AS "pageCount", candidate_count AS "candidateCount",
    (SELECT count(*)::int FROM acquisition_parts p WHERE p.file_key = s.file_key AND p.status = 'done') AS "pagesDone",
    last_error AS "lastError", updated_at AS "updatedAt" FROM acquisition_sources s ORDER BY updated_at DESC LIMIT 25`)).rows;
  return {
    enabled: acquisitionEnabled() && started, paused, workers: WORKERS, figmaBackoffUntil: figmaBackoffUntil(),
    scope: acquisitionScope(), githubDiscovery: githubDiscoveryEnabled(),
    figmaTokenSet: Boolean(process.env.FIGMA_ACCESS_TOKEN?.trim()), requestsPerMinute: Math.round(60_000 / startSpacingFor()),
    files: await acquisitionFiles(),
    sources: await count("acquisition_sources"), parts: await count("acquisition_parts"), discovery, recent,
  };
}

/** Every file in the queue with its parts, for the Imports view. Newest activity first. */
export async function acquisitionFiles() {
  const sources = (await db.execute(sql`SELECT file_key, name, status, version, candidate_count, last_error, next_attempt_at, updated_at, discovered_via
    FROM acquisition_sources ORDER BY updated_at DESC LIMIT 200`)).rows as any[];
  if (!sources.length) return [];
  const parts = (await db.execute(sql`SELECT id, file_key, page_id, page_name, status, node_count, last_error FROM acquisition_parts
    WHERE file_key IN (SELECT file_key FROM acquisition_sources ORDER BY updated_at DESC LIMIT 200) ORDER BY id`)).rows as any[];
  const iso = (v: unknown) => (v == null ? null : new Date(v as string).toISOString());
  return sources.map(s => ({
    fileKey: s.file_key, name: s.name, status: s.status, version: s.version, candidateCount: s.candidate_count,
    lastError: s.last_error, nextAttemptAt: iso(s.next_attempt_at), updatedAt: iso(s.updated_at),
    discoveredVia: [...new Set(((s.discovered_via ?? []) as { provider: string }[]).map(v => v.provider))],
    parts: parts.filter(p => p.file_key === s.file_key).map(p => ({
      id: p.id, nodeId: p.page_id, pageName: p.page_name, status: p.status, nodeCount: p.node_count, lastError: p.last_error,
    })),
  }));
}
