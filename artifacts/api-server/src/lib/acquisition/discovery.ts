import fs from "node:fs/promises";
import path from "node:path";
import { ReplitConnectors } from "@replit/connectors-sdk";
import { sql } from "drizzle-orm";
import { db, acquisitionDiscoveryTable, acquisitionSourcesTable } from "@workspace/db";
import { findManifestPath } from "../manifest";

/**
 * Search terms span the full Librarian scope, not only component kits:
 * UI kits, whole sites, wireframes, e-textbooks, card stacks, storyflow
 * boards, desktop/web surfaces, diagrams and data visualization.
 */
export const DISCOVERY_TOPICS = [
  "ui kit", "design system", "component library", "wireframe", "wireframe kit", "website template",
  "landing page", "dashboard", "admin template", "desktop app", "web app", "mobile app",
  "ebook", "textbook", "reader app", "flashcards", "card", "storyboard", "user flow",
  "flowchart", "figjam", "diagram", "mind map", "sitemap", "information architecture",
  "data visualization", "chart", "infographic", "prototype", "interactive",
];
const URL_PATTERNS = ["figma.com/file/", "figma.com/design/", "figma.com/board/"];
const KEY_PATTERN = /figma\.com\/(?:file|design|board|proto)\/([A-Za-z0-9]{15,40})/g;

export function extractFigmaKeys(text: string): string[] {
  const keys = new Set<string>();
  for (const m of text.matchAll(KEY_PATTERN)) if (!/^\d+$/.test(m[1])) keys.add(m[1]);
  return [...keys];
}

export async function upsertDiscovered(fileKeys: string[], via: { provider: string; ref: string; query?: string }) {
  for (const fileKey of fileKeys) {
    await db.insert(acquisitionSourcesTable).values({ fileKey, discoveredVia: [via] }).onConflictDoUpdate({
      target: acquisitionSourcesTable.fileKey,
      set: {
        discoveredVia: sql`CASE WHEN ${acquisitionSourcesTable.discoveredVia} @> ${JSON.stringify([via])}::jsonb
          THEN ${acquisitionSourcesTable.discoveredVia}
          ELSE ${acquisitionSourcesTable.discoveredVia} || ${JSON.stringify([via])}::jsonb END`,
      },
    });
  }
}

/** Files the project already references (catalog, manifest, imported knowledge). */
export async function seedKnownSources() {
  const dir = path.dirname(findManifestPath());
  for (const file of ["source-catalog.json", "manifest.json", "knowledge.json"]) {
    const text = await fs.readFile(path.join(dir, file), "utf8").catch(() => "");
    const keys = new Set<string>(extractFigmaKeys(text));
    for (const m of text.matchAll(/"fileKey"\s*:\s*"([A-Za-z0-9]{15,40})"/g)) keys.add(m[1]);
    await upsertDiscovered([...keys], { provider: "project", ref: file });
  }
}

/** Keys or URLs in READY_FOR_DEV_FILES (shared with the scheduled job) or ACQUISITION_FILE_KEYS; comma, space or newline separated. */
export function configuredFileKeys(value = `${process.env.READY_FOR_DEV_FILES ?? ""} ${process.env.ACQUISITION_FILE_KEYS ?? ""}`): string[] {
  const keys = new Set<string>(extractFigmaKeys(value));
  for (const token of value.split(/[\s,]+/)) if (/^[A-Za-z0-9]{15,40}$/.test(token) && !/^\d+$/.test(token)) keys.add(token);
  return [...keys];
}
/** RD-09: the committed watch list, one Figma link or key per line ("#" starts a comment). */
export const WATCH_LIST_FILE = "ready-for-dev-files.txt";
export function watchListKeys(text: string): string[] {
  return configuredFileKeys(text.split("\n").map(l => l.replace(/#.*$/, "")).join(" "));
}
export async function seedConfiguredFiles() {
  const listed = await fs.readFile(path.join(path.dirname(findManifestPath()), WATCH_LIST_FILE), "utf8").catch(() => "");
  const keys = [...new Set([...configuredFileKeys(), ...watchListKeys(listed)])];
  if (keys.length) await upsertDiscovered(keys, { provider: "config", ref: "READY_FOR_DEV_FILES" });
}
/** RD-07: GitHub code search for public files is off unless ACQUISITION_DISCOVERY=on. */
export const githubDiscoveryEnabled = (value = process.env.ACQUISITION_DISCOVERY) => value?.trim().toLowerCase() === "on";

export async function ensureDiscoveryQueries() {
  const rows = DISCOVERY_TOPICS.flatMap(topic => URL_PATTERNS.map(p => {
    const query = `"${p}" ${topic}`;
    return { id: `github:${query}`, provider: "github", query };
  }));
  await db.insert(acquisitionDiscoveryTable).values(rows).onConflictDoNothing();
}

const connectors = new ReplitConnectors();
const RESCAN_MS = 7 * 24 * 3600_000;

/** Runs one page of the least recently run GitHub code search. Returns false when idle. */
export async function runDiscoveryStep(): Promise<boolean> {
  // Re-open exhausted searches weekly so newly published files are found.
  await db.execute(sql`UPDATE acquisition_discovery SET exhausted = false, next_page = 1
    WHERE exhausted AND last_run_at < ${new Date(Date.now() - RESCAN_MS)}`);
  const [row] = (await db.execute(sql`SELECT * FROM acquisition_discovery WHERE NOT exhausted
    ORDER BY last_run_at NULLS FIRST LIMIT 1`)).rows as any[];
  if (!row) return false;
  const page = Number(row.next_page);
  try {
    const res = await connectors.proxy("github-source-control",
      `/search/code?q=${encodeURIComponent(row.query)}&per_page=100&page=${page}`,
      { method: "GET", headers: { Accept: "application/vnd.github.text-match+json" } });
    if (res.status === 403 || res.status === 429) {
      const reset = Number(res.headers.get("x-ratelimit-reset"));
      const retry = Number(res.headers.get("retry-after"));
      const until = retry ? Date.now() + retry * 1000 : reset ? reset * 1000 : Date.now() + 60_000;
      throw Object.assign(new Error(`GitHub search rate limited until ${new Date(until).toISOString()}`), { until });
    }
    if (!res.ok) throw new Error(`GitHub search HTTP ${res.status}`);
    const data = await res.json() as { items?: { html_url: string; repository: { full_name: string }; text_matches?: { fragment: string }[] }[] };
    const items = data.items ?? [];
    let found = 0;
    for (const item of items) {
      const keys = extractFigmaKeys((item.text_matches ?? []).map(m => m.fragment).join("\n"));
      found += keys.length;
      await upsertDiscovered(keys, { provider: "github", ref: item.html_url, query: row.query });
    }
    // GitHub search returns at most 1,000 results (10 pages of 100).
    const exhausted = items.length < 100 || page >= 10;
    await db.execute(sql`UPDATE acquisition_discovery SET next_page = ${exhausted ? 1 : page + 1}, exhausted = ${exhausted},
      found = found + ${found}, last_run_at = now(), last_error = NULL WHERE id = ${row.id}`);
  } catch (e: any) {
    await db.execute(sql`UPDATE acquisition_discovery SET last_run_at = now(), last_error = ${String(e?.message ?? e).slice(0, 300)} WHERE id = ${row.id}`);
    if (e?.until) await new Promise(r => setTimeout(r, Math.min(e.until - Date.now(), 15 * 60_000)));
  }
  return true;
}
