import { Storage } from "@google-cloud/storage";
import { createHash } from "node:crypto";

// Same sidecar credentials as the App Storage service template.
const endpoint = "http://127.0.0.1:1106";
const storage = new Storage({
  credentials: {
    audience: "replit", subject_token_type: "access_token", token_url: `${endpoint}/token`,
    type: "external_account", credential_source: {
      url: `${endpoint}/credential`, format: { type: "json", subject_token_field_name: "access_token" },
    }, universe_domain: "googleapis.com",
  }, projectId: "",
});
function bucket() {
  const id = process.env.DEFAULT_OBJECT_STORAGE_BUCKET_ID;
  if (!id) throw new Error("App Storage is not configured");
  return storage.bucket(id);
}
export async function saveEvidence(bytes: Buffer, contentType: string) {
  const ref = `figma-evidence/${createHash("sha256").update(bytes).digest("hex")}`;
  await bucket().file(ref).save(bytes, { resumable: false, contentType });
  return ref;
}
export async function readEvidence(ref: string) {
  if (!/^figma-evidence\/[a-f0-9]{64}$/.test(ref)) throw new Error("Invalid evidence reference");
  const [bytes] = await bucket().file(ref).download();
  return bytes;
}
export class FigmaRateLimit extends Error {
  constructor(public retryAt: string, public detail: { planTier?: string | null; limitType?: string | null } = {}) {
    super(`Figma rate limit; retry after ${retryAt}${detail.planTier ? ` (plan tier ${detail.planTier}, ${detail.limitType ?? "unknown"} limit)` : ""}`);
  }
}
const GLOBAL_BACKOFF_CAP_MS = 10 * 60_000;
// Shared Figma limiter: a few requests may be in flight at once (different
// parts of different files), request starts are spaced, and a 429 pauses all
// callers until Figma's retry time.
const maxConcurrent = Math.max(1, Number(process.env.FIGMA_CONCURRENCY ?? 3) || 3);
// Figma's per-file-plan limit for file, node and image reads (Tier 1) is
// 15 a minute on an Organization plan for Dev and Full seats. Start requests
// no faster than FIGMA_REQUESTS_PER_MINUTE (default 12) to stay under it.
export function startSpacingFor(value = process.env.FIGMA_REQUESTS_PER_MINUTE) {
  const perMinute = Number(value);
  return Math.ceil(60_000 / (Number.isFinite(perMinute) && perMinute > 0 ? perMinute : 12));
}
const startSpacingMs = startSpacingFor();
let inFlight = 0;
let nextStartAt = 0;
let nextRequestAt = 0;
const waiters: (() => void)[] = [];
async function acquireSlot() {
  if (inFlight >= maxConcurrent) await new Promise<void>(r => waiters.push(r));
  inFlight++;
  const wait = nextStartAt - Date.now();
  nextStartAt = Math.max(Date.now(), nextStartAt) + startSpacingMs;
  if (wait > 0) await new Promise(r => setTimeout(r, wait));
}
function releaseSlot() { inFlight--; waiters.shift()?.(); }
export const figmaBackoffUntil = () => (nextRequestAt > Date.now() ? new Date(nextRequestAt).toISOString() : null);
export async function figmaRead(endpoint: string): Promise<any> {
  await acquireSlot();
  try {
    const token = process.env.FIGMA_ACCESS_TOKEN;
    if (!token) throw new Error("FIGMA_ACCESS_TOKEN is not configured");
    if (nextRequestAt > Date.now()) await new Promise(r => setTimeout(r, Math.min(1000, nextRequestAt - Date.now())));
    if (nextRequestAt > Date.now() + 1000) throw new FigmaRateLimit(new Date(nextRequestAt).toISOString());
    const response = await fetch(`https://api.figma.com/v1${endpoint}`, {
      headers: { "X-Figma-Token": token }, signal: AbortSignal.timeout(180000),
    });
    if (response.status === 429) {
      const header = response.headers.get("retry-after") ?? "60";
      const seconds = Number(header);
      const until = Number.isFinite(seconds) ? Date.now() + Math.max(1, seconds) * 1000 : Math.max(Date.now() + 60000, Date.parse(header) || 0);
      // Figma budgets depend on the plan that owns the file. A long wait (days)
      // is that file's budget, not a reason to stop every other download.
      if (until - Date.now() <= GLOBAL_BACKOFF_CAP_MS) nextRequestAt = until;
      throw new FigmaRateLimit(new Date(until).toISOString(), {
        planTier: response.headers.get("x-figma-plan-tier"), limitType: response.headers.get("x-figma-rate-limit-type"),
      });
    }
    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as { err?: string };
      throw new FigmaHttpError(response.status, `Figma HTTP ${response.status}: ${String(data.err ?? "Request failed").slice(0, 150)}`);
    }
    return await response.json();
  } finally { releaseSlot(); }
}
export class FigmaHttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}
export async function cachePreview(fileKey: string, nodeId: string) {
  const data = await figmaRead(`/images/${fileKey}?ids=${encodeURIComponent(nodeId)}&format=png&scale=0.5`);
  const url = data.images?.[nodeId];
  if (!url) throw new Error("Figma returned no rendered preview for this node");
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !(/(^|\.)figma\.com$|(^|\.)amazonaws\.com$/.test(parsed.hostname))) throw new Error("Unexpected Figma image host");
  const response = await fetch(url, { signal: AbortSignal.timeout(60000), redirect: "error" });
  if (!response.ok) throw new Error(`Preview download failed (${response.status})`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length > 20_000_000) throw new Error("Preview exceeds 20MB limit");
  return saveEvidence(bytes, "image/png");
}
