import pg from "pg";

/**
 * Connection to the Supabase database that holds the Librarian registry.
 * Separate from DATABASE_URL (the app's own Postgres, used for the
 * acquisition queue), and created only when first used. TLS settings come
 * from the connection string (Supabase gives one with sslmode).
 */
let pool: pg.Pool | undefined;
export const supabaseConfigured = () => Boolean(process.env.SUPABASE_DB_URL);
export function supabasePool(): pg.Pool {
  const url = process.env.SUPABASE_DB_URL;
  if (!url) throw new Error("SUPABASE_DB_URL is not set");
  pool ??= new pg.Pool({ connectionString: url, max: 3 });
  return pool;
}
export type RegistryClient = pg.PoolClient;
