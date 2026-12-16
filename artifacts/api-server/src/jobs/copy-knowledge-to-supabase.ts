/**
 * One-time copy of docs/wireframe-library/knowledge.json into the Supabase
 * registry. Refuses to run if the Supabase registry already holds sources or
 * assets, so it can never overwrite newer data.
 *   SUPABASE_DB_URL=... node artifacts/api-server/dist/jobs/copy-knowledge-to-supabase.mjs
 */
import fs from "node:fs/promises";
import type { KnowledgeStore } from "@workspace/wireframe-librarian";
import { supabasePool } from "@workspace/db/supabase";
import { knowledgePath } from "../lib/knowledge-store";
import { loadStore, saveChanges, REGISTRY_LOCK } from "../lib/knowledge-supabase";

async function main() {
  const file = JSON.parse(await fs.readFile(knowledgePath(), "utf8")) as KnowledgeStore;
  const client = await supabasePool().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [REGISTRY_LOCK]);
    const current = await loadStore(client);
    if (current.sources.length || current.assets.length) throw new Error("Supabase registry is not empty; nothing copied");
    await saveChanges(client, current, file);
    await client.query("COMMIT");
    console.log(`Copied ${file.sources.length} sources, ${file.assets.length} assets, ${file.assertions.length} assertions, ${file.relationships.length} relationships`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw e;
  } finally { client.release(); await supabasePool().end(); }
}
main().catch(e => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
