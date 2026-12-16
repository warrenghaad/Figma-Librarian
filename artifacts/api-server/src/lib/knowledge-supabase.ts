import type { RegistryClient as PoolClient } from "@workspace/db/supabase";
import { emptyKnowledge, type KnowledgeStore } from "@workspace/wireframe-librarian";

/**
 * The registry in Supabase: one table per collection of KnowledgeStore, each
 * row holding one record as JSON (supabase/migrations/*_librarian_registry.sql).
 * The app still edits a whole KnowledgeStore; saving writes only the records
 * that changed, inside one transaction.
 */
export const COLLECTIONS = ["sources", "assets", "assertions", "relationships", "definitions", "rules", "jobs", "conflicts", "history"] as const;
type Collection = typeof COLLECTIONS[number];
type Row = { id: string; data: unknown };

/** History entries have no id of their own; their position is their id. */
export function rowsOf(store: KnowledgeStore, c: Collection): Row[] {
  if (c === "history") return store.history.map((data, i) => ({ id: String(i).padStart(8, "0"), data }));
  return (store[c] as { id: string }[]).map(data => ({ id: data.id, data }));
}

/** What to write to turn `before` into `after`, per collection. */
export function diffStores(before: KnowledgeStore, after: KnowledgeStore) {
  return COLLECTIONS.map(c => {
    const old = new Map(rowsOf(before, c).map(r => [r.id, JSON.stringify(r.data)]));
    const next = rowsOf(after, c);
    const keep = new Set(next.map(r => r.id));
    return {
      collection: c,
      upserts: next.filter(r => old.get(r.id) !== JSON.stringify(r.data)),
      deletes: [...old.keys()].filter(id => !keep.has(id)),
    };
  });
}

export async function loadStore(client: PoolClient): Promise<KnowledgeStore> {
  const store = emptyKnowledge();
  for (const c of COLLECTIONS) {
    const { rows } = await client.query<{ data: any }>(`SELECT data FROM librarian.${c} ORDER BY id`);
    (store as any)[c] = rows.map(r => r.data);
  }
  // Relationships, assets etc. keep insertion order in the file; ORDER BY id is
  // stable and that is all the app relies on.
  return store;
}

export async function saveChanges(client: PoolClient, before: KnowledgeStore, after: KnowledgeStore) {
  for (const { collection, upserts, deletes } of diffStores(before, after)) {
    if (deletes.length) await client.query(`DELETE FROM librarian.${collection} WHERE id = ANY($1::text[])`, [deletes]);
    for (const r of upserts) {
      await client.query(`INSERT INTO librarian.${collection} (id, data, updated_at) VALUES ($1, $2::jsonb, now())
        ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data, updated_at = now()`, [r.id, JSON.stringify(r.data)]);
    }
  }
}

/** Serializes every writer (web server and scheduled job) on one database lock. */
export const REGISTRY_LOCK = 72_017_001;
