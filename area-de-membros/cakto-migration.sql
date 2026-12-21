create table if not exists public.quiz_events (
 session uuid not null, sequence integer not null check (sequence > 0 and sequence < 1000),
 event text not null, question smallint, answer smallint, stage text,
 recorded_at timestamptz not null default now(), primary key(session, sequence)
);
alter table public.quiz_events enable row level security;
revoke all on public.quiz_events from anon, authenticated;
grant select, insert, update on public.quiz_events to service_role;

create table if not exists public.cakto_orders (
 id uuid primary key, email text not null, product_level smallint not null check(product_level between 1 and 3),
 status text not null check(status in ('paid','refunded','chargedback')), parent_ref text not null, ref_id text not null,
 callback uuid, amount numeric, fees numeric, producer_net numeric,
 occurred_at timestamptz not null, updated_at timestamptz not null default now()
);
create index if not exists cakto_orders_email_idx on public.cakto_orders(email);
alter table public.cakto_orders enable row level security;
revoke all on public.cakto_orders from anon, authenticated;
grant select, insert, update on public.cakto_orders to service_role;

alter table public.app_users add column if not exists cakto_access_mask smallint;
alter table public.app_users add column if not exists legacy_level smallint;
alter table public.app_users add column if not exists cakto_login_sent boolean not null default false;
