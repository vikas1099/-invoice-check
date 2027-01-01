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
  status text not null default 'extracted',
  created_at timestamptz not null default now()
);

-- Last line of defence: the database itself refuses a second approval.
create unique index if not exists one_approval_per_file on invoices (file_hash) where status = 'approved';
create unique index if not exists one_approval_per_invoice on invoices (vendor_key, number_key) where status = 'approved';

create table if not exists invoice_events (
  id bigint generated always as identity primary key,
  invoice_id uuid not null references invoices (id) on delete cascade,
  action text not null,
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists events_by_invoice on invoice_events (invoice_id);

-- Version 2. Only adds to the tables above, so it is safe to run on every deploy and over version 1 data.
alter table invoices add column if not exists exported_at timestamptz; -- the payment file this invoice went into
alter table invoices add column if not exists deleted_at timestamptz;  -- no longer used: deleting used to hide an invoice, and now erases it
delete from invoices where deleted_at is not null;
alter table invoices drop constraint if exists invoices_status_check;
alter table invoices add constraint invoices_status_check check (status in ('extracted', 'review', 'approved', 'rejected'));
alter table invoice_events drop constraint if exists invoice_events_action_check;
alter table invoice_events add constraint invoice_events_action_check check (action in
  ('uploaded', 'edited', 'review', 'approved', 'rejected', 'reopened', 'exported', 'deleted', 'restored', 'gst_read'));

-- Payments made before this tool was used, imported from a CSV file.
create table if not exists past_payments (
  id bigint generated always as identity primary key,
  vendor text not null,
  tax_id text,
  invoice_number text not null,
  total double precision,
  paid_on text,
  vendor_key text not null,
  number_key text not null,
  unique (vendor_key, number_key)
);
