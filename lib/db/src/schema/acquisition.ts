import { pgTable, text, timestamp, jsonb, integer, serial, boolean, uniqueIndex, index } from "drizzle-orm/pg-core";

/**
 * Automated source acquisition. Each Figma file discovered by any provider is
 * one source; its pages are downloaded as independent parts so several workers
 * can fetch different parts of different files in parallel.
 */
export const acquisitionSourcesTable = pgTable("acquisition_sources", {
  fileKey: text("file_key").primaryKey(),
  name: text("name"),
  /** discovered | outlining | downloading | ready | unavailable | failed */
  status: text("status").notNull().default("discovered"),
  discoveredVia: jsonb("discovered_via").$type<{ provider: string; ref: string; query?: string }[]>().notNull().default([]),
  version: text("version"),
  lastModified: text("last_modified"),
  pageCount: integer("page_count"),
  nodeCounts: jsonb("node_counts").$type<Record<string, number>>(),
  candidateCount: integer("candidate_count"),
  snapshotRef: text("snapshot_ref"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  lastError: text("last_error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [index("acquisition_sources_status_idx").on(t.status)]);

export const acquisitionPartsTable = pgTable("acquisition_parts", {
  id: serial("id").primaryKey(),
  fileKey: text("file_key").notNull(),
  pageId: text("page_id").notNull(),
  pageName: text("page_name"),
  /** queued | running | done | failed */
  status: text("status").notNull().default("queued"),
  snapshotRef: text("snapshot_ref"),
  nodeCount: integer("node_count"),
  attempts: integer("attempts").notNull().default(0),
  nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }),
  lastError: text("last_error"),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
}, t => [uniqueIndex("acquisition_parts_file_page_idx").on(t.fileKey, t.pageId), index("acquisition_parts_status_idx").on(t.status)]);

export const acquisitionDiscoveryTable = pgTable("acquisition_discovery", {
  id: text("id").primaryKey(),
  provider: text("provider").notNull(),
  query: text("query").notNull(),
  nextPage: integer("next_page").notNull().default(1),
  exhausted: boolean("exhausted").notNull().default(false),
  found: integer("found").notNull().default(0),
  lastRunAt: timestamp("last_run_at", { withTimezone: true }),
  lastError: text("last_error"),
});

export type AcquisitionSource = typeof acquisitionSourcesTable.$inferSelect;
export type AcquisitionPart = typeof acquisitionPartsTable.$inferSelect;
