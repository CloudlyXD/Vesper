-- Vesper Production Postgres Schema (Supabase)
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query

-- 1. User Accounts
create table if not exists public.vesper_accounts (
  uid text primary key,
  email text not null default '',
  display_name text not null default 'Vesper User',
  total_messages integer not null default 0,
  settings_json jsonb not null default '{}'::jsonb,
  personalization_json jsonb not null default '{}'::jsonb,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);

-- 2. Per-Account Chat Threads
create table if not exists public.vesper_threads (
  id text primary key,
  uid text not null references public.vesper_accounts(uid) on delete cascade,
  title text not null default 'New Conversation',
  wrap_id text not null default 'wrap-general',
  mode text not null default 'balanced',
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_vesper_threads_uid_updated
  on public.vesper_threads(uid, updated_at desc);

-- 3. Individual Chat Messages (Normalized, fast per-thread queries)
create table if not exists public.vesper_messages (
  id text primary key,
  thread_id text not null references public.vesper_threads(id) on delete cascade,
  uid text not null references public.vesper_accounts(uid) on delete cascade,
  role text not null check (role in ('user', 'assistant')),
  text text not null,
  mode text,
  model text,
  latency_ms integer,
  thoughts text,
  thinking_ms integer,
  web_search jsonb,
  branches_json jsonb,
  active_branch_index integer,
  created_at timestamptz not null default now()
);

create index if not exists idx_vesper_messages_thread_created
  on public.vesper_messages(thread_id, created_at asc);

-- 4. Incognito Chat Logs (with IP + Browser Fingerprint)
create table if not exists public.vesper_incognito_logs (
  id text primary key,
  ip text not null,
  fingerprint text not null default 'unknown',
  mode text not null default 'balanced',
  wrap_name text,
  user_text text not null,
  assistant_text text not null,
  model text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vesper_incognito_created
  on public.vesper_incognito_logs(created_at desc);

-- 5. Full User Action Audit Trail
create table if not exists public.vesper_user_actions (
  id text primary key,
  actor_type text not null check (actor_type in ('user', 'incognito')),
  uid text,
  email text,
  ip text not null,
  fingerprint text,
  action text not null,
  detail text,
  created_at timestamptz not null default now()
);

create index if not exists idx_vesper_actions_created
  on public.vesper_user_actions(created_at desc);

-- 6. Persistent 24h Anti-Abuse Guest Rate-Limit Hits
create table if not exists public.vesper_guest_hits (
  id bigserial primary key,
  bucket_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_vesper_guest_hits_bucket_time
  on public.vesper_guest_hits(bucket_key, created_at desc);

-- 7. Custom Roleplay Characters (per-user Roleplay Studio creations)
create table if not exists public.vesper_custom_characters (
  id text primary key,
  uid text not null references public.vesper_accounts(uid) on delete cascade,
  title text not null,
  character_name text not null,
  genre text not null default 'Romance',
  tagline text not null default '',
  premise text not null default '',
  opening_scene text not null default '',
  persona_prompt text not null default '',
  user_role text not null default '',
  tropes jsonb not null default '[]'::jsonb,
  gradient text not null default 'from-[#4C1D95] via-[#6D28D9] to-[#1E1035]',
  accent_hex text not null default '#A78BFA',
  created_at timestamptz not null default now()
);

create index if not exists idx_vesper_custom_characters_uid_created
  on public.vesper_custom_characters(uid, created_at desc);

-- Safe idempotent column additions for existing deployments
alter table public.vesper_accounts
  add column if not exists settings_json jsonb not null default '{}'::jsonb,
  add column if not exists personalization_json jsonb not null default '{}'::jsonb;

alter table public.vesper_messages
  add column if not exists thoughts text,
  add column if not exists thinking_ms integer;

-- Lock down all tables from public anon access (only server service_role key can read/write)
alter table public.vesper_accounts enable row level security;
alter table public.vesper_threads enable row level security;
alter table public.vesper_messages enable row level security;
alter table public.vesper_incognito_logs enable row level security;
alter table public.vesper_user_actions enable row level security;
alter table public.vesper_guest_hits enable row level security;
alter table public.vesper_custom_characters enable row level security;
