-- Librarian registry in Supabase (replaces docs/wireframe-library/knowledge.json).
-- Each record keeps its full JSON in `data`, so the app's record types stay the
-- single definition of a record. The extra columns are generated from `data` so
-- the registry can be filtered, joined and studied with plain SQL.
create schema if not exists librarian;

create table if not exists librarian.sources (
  id text primary key,
  data jsonb not null,
  file_key text generated always as (data->>'fileKey') stored,
  label text generated always as (data->>'label') stored,
  domain text generated always as (data->>'domain') stored,
  status text generated always as (data->>'status') stored,
  version text generated always as (data->>'version') stored,
  updated_at timestamptz not null default now()
);

create table if not exists librarian.assets (
  id text primary key,
  data jsonb not null,
  source_id text generated always as (data->>'sourceId') stored,
  node_id text generated always as (data->>'nodeId') stored,
  label text generated always as (data->>'label') stored,
  kind text generated always as (data->>'kind') stored,
  page text generated always as (data->>'page') stored,
  present boolean generated always as ((data->>'present')::boolean) stored,
  updated_at timestamptz not null default now()
);
create index if not exists assets_source_idx on librarian.assets (source_id);

-- The logic proposed for each asset: purposes, roles, atomic level, tier, axes.
create table if not exists librarian.assertions (
  id text primary key,
  data jsonb not null,
  asset_id text generated always as (data->>'assetId') stored,
  atomic_level text generated always as (data->>'atomicLevel') stored,
  status text generated always as (data->>'status') stored,
  updated_at timestamptz not null default now()
);
create index if not exists assertions_asset_idx on librarian.assertions (asset_id);

create table if not exists librarian.relationships (
  id text primary key,
  data jsonb not null,
  from_id text generated always as (data->>'from') stored,
  to_id text generated always as (data->>'to') stored,
  type text generated always as (data->>'type') stored,
  status text generated always as (data->>'status') stored,
  updated_at timestamptz not null default now()
);

create table if not exists librarian.definitions (
  id text primary key,
  data jsonb not null,
  asset_id text generated always as (data->>'assetId') stored,
  updated_at timestamptz not null default now()
);

create table if not exists librarian.rules (
  id text primary key,
  data jsonb not null,
  asset_id text generated always as (data->>'assetId') stored,
  status text generated always as (data->>'status') stored,
  updated_at timestamptz not null default now()
);

create table if not exists librarian.jobs (
  id text primary key,
  data jsonb not null,
  source_id text generated always as (data->>'sourceId') stored,
  status text generated always as (data->>'status') stored,
  updated_at timestamptz not null default now()
);

create table if not exists librarian.conflicts (
  id text primary key,
  data jsonb not null,
  asset_id text generated always as (data->>'assetId') stored,
  resolved boolean generated always as ((data->>'resolved')::boolean) stored,
  updated_at timestamptz not null default now()
);

-- Append-only review history; id is the entry's position.
create table if not exists librarian.history (
  id text primary key,
  data jsonb not null,
  target_id text generated always as (data->>'targetId') stored,
  action text generated always as (data->>'action') stored,
  updated_at timestamptz not null default now()
);

-- Only the server (service role or direct database connection) writes.
-- Row level security is on with no policies, so the public API cannot read or
-- write until a read policy is added on purpose.
alter table librarian.sources enable row level security;
alter table librarian.assets enable row level security;
alter table librarian.assertions enable row level security;
alter table librarian.relationships enable row level security;
alter table librarian.definitions enable row level security;
alter table librarian.rules enable row level security;
alter table librarian.jobs enable row level security;
alter table librarian.conflicts enable row level security;
alter table librarian.history enable row level security;
