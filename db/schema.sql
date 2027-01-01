create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  file_type text not null,
  file_hash text not null,
  file_data bytea not null, -- shortcut: fine at demo size, move to object storage for real volumes
  ai_data jsonb not null,   -- what the AI read, never changed
  fields jsonb not null,    -- current values, including clerk edits
  vendor_key text not null,
  number_key text not null,
  status text not null default 'extracted' check (status in ('extracted', 'review', 'approved')),
  created_at timestamptz not null default now()
);

-- Last line of defence: the database itself refuses a second approval.
create unique index if not exists one_approval_per_file on invoices (file_hash) where status = 'approved';
create unique index if not exists one_approval_per_invoice on invoices (vendor_key, number_key) where status = 'approved';

create table if not exists invoice_events (
  id bigint generated always as identity primary key,
  invoice_id uuid not null references invoices (id) on delete cascade,
  action text not null check (action in ('uploaded', 'edited', 'review', 'approved')),
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists events_by_invoice on invoice_events (invoice_id);
