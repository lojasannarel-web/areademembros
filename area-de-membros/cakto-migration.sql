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

create or replace function public.apply_cakto_order(
 p_id uuid,p_email text,p_name text,p_password_hash text,p_level smallint,p_status text,
 p_parent_ref text,p_ref_id text,p_callback uuid,p_amount numeric,p_fees numeric,p_net numeric,p_occurred_at timestamptz
) returns jsonb language plpgsql security invoker set search_path=public as $$
declare u public.app_users%rowtype; access_mask integer; previous_mask integer; legacy integer; was_created boolean := false;
begin
 perform pg_advisory_xact_lock(hashtext(p_email));
 select * into u from public.app_users where email=p_email for update;
 if found and u.role <> 'aluna' then return jsonb_build_object('ignored',true); end if;
 insert into public.cakto_orders(id,email,product_level,status,parent_ref,ref_id,callback,amount,fees,producer_net,occurred_at)
 values(p_id,p_email,p_level,p_status,p_parent_ref,p_ref_id,p_callback,p_amount,p_fees,p_net,p_occurred_at)
 on conflict(id) do update set status=excluded.status,occurred_at=excluded.occurred_at,updated_at=now()
 where cakto_orders.email=excluded.email and
 (cakto_orders.occurred_at < excluded.occurred_at or (cakto_orders.occurred_at=excluded.occurred_at and excluded.status<>'paid'));
 select coalesce(bit_or(1 << (o.product_level-1)),0) into access_mask
 from public.cakto_orders o
 where o.email=p_email and o.status='paid' and
 (o.product_level=1 or exists (select 1 from public.cakto_orders m where m.ref_id=o.parent_ref and m.email=o.email and m.status='paid' and m.product_level=1));
 if u.id is null then
   if access_mask=0 then return jsonb_build_object('ignored',true); end if;
   insert into public.app_users(name,email,password_hash,role,level,blocked,cakto_access_mask,legacy_level)
   values(p_name,p_email,p_password_hash,'aluna',case when access_mask & 4 <> 0 then 3 when access_mask & 2 <> 0 then 2 else 1 end,false,access_mask,0)
   returning * into u;
   was_created:=true;
 else
   legacy:=coalesce(u.legacy_level,u.level);
   if u.cakto_access_mask is null and u.blocked then legacy:=0; end if;
   previous_mask:=coalesce(u.cakto_access_mask,0);
   update public.app_users set cakto_access_mask=access_mask,legacy_level=legacy,
      level=greatest(1,legacy,case when access_mask & 4 <> 0 then 3 when access_mask & 2 <> 0 then 2 when access_mask & 1 <> 0 then 1 else 0 end),
      blocked=case when legacy=0 and access_mask=0 then true when access_mask<>0 and previous_mask=0 then false else blocked end
    where id=u.id returning * into u;
 end if;
 return jsonb_build_object('id',u.id,'email',u.email,'name',u.name,'created',was_created,'login_sent',u.cakto_login_sent,'active',not u.blocked,'mask',access_mask);
end;
$$;
revoke execute on function public.apply_cakto_order(uuid,text,text,text,smallint,text,text,text,uuid,numeric,numeric,numeric,timestamptz) from public, anon, authenticated;
grant execute on function public.apply_cakto_order(uuid,text,text,text,smallint,text,text,text,uuid,numeric,numeric,numeric,timestamptz) to service_role;
create table if not exists public.cakto_login_tokens (
 token_hash text primary key, user_id uuid not null references public.app_users(id) on delete cascade,
 expires_at timestamptz not null, used_at timestamptz
);
alter table public.cakto_login_tokens enable row level security;
revoke all on public.cakto_login_tokens from anon,authenticated;
grant select,insert,update,delete on public.cakto_login_tokens to service_role;

alter table public.app_users add column if not exists cakto_login_claimed_at timestamptz;
