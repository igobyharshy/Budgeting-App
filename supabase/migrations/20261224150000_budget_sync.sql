-- Everything the sync server keeps. The schema is not exposed through the
-- Data API, and row level security is on with no policies, so only the
-- budget-sync function can read or write it.
create schema if not exists sync;
revoke all on schema sync from public, anon, authenticated;

create table sync.budget_files (
  id text primary key check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  owner uuid not null references auth.users (id) on delete cascade,
  -- Null after a reset, until the next upload starts a new group.
  group_id uuid unique,
  name text not null check (length(name) between 1 and 200),
  sync_version smallint,
  encrypt_meta text,
  encrypt_key_id text,
  encrypt_salt text,
  encrypt_test text,
  -- The budget as a zip. New devices start from it, then catch up on messages.
  contents bytea not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index budget_files_owner on sync.budget_files (owner);

create table sync.groups (
  id uuid primary key,
  file_id text not null references sync.budget_files (id) on delete cascade,
  merkle text not null default '{}'
);
create index groups_file on sync.groups (file_id);

create table sync.messages (
  group_id uuid not null references sync.groups (id) on delete cascade,
  -- Compared byte by byte, which is how the clients order them.
  timestamp text collate "C" not null,
  is_encrypted boolean not null,
  content bytea not null,
  primary key (group_id, timestamp)
);

alter table sync.budget_files enable row level security;
alter table sync.groups enable row level security;
alter table sync.messages enable row level security;
revoke all on all tables in schema sync from public, anon, authenticated;
