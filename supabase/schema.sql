create extension if not exists pgcrypto;

create table if not exists public.invoices (
  id uuid primary key default gen_random_uuid(),
  merchant text not null,
  client text not null,
  amount numeric not null check (amount > 0),
  token text not null check (token in ('USDC', 'SOL')),
  memo text not null,
  due_date date,
  reference text not null unique,
  invoice_id text unique,
  onchain_invoice text unique,
  create_signature text,
  status text not null default 'pending' check (status in ('pending', 'paid', 'overdue')),
  signature text,
  created_at timestamptz not null default now()
);

alter table public.invoices add column if not exists invoice_id text;
alter table public.invoices add column if not exists onchain_invoice text;
alter table public.invoices add column if not exists create_signature text;
create unique index if not exists invoices_invoice_id_unique_idx on public.invoices (invoice_id) where invoice_id is not null;
create unique index if not exists invoices_onchain_invoice_unique_idx on public.invoices (onchain_invoice) where onchain_invoice is not null;

alter table public.invoices enable row level security;
drop policy if exists "Public can read invoices" on public.invoices;
create policy "Public can read invoices" on public.invoices for select using (true);
revoke insert, update, delete on public.invoices from anon, authenticated;
grant select on public.invoices to anon, authenticated;

create index if not exists invoices_merchant_created_at_idx on public.invoices (merchant, created_at desc);
