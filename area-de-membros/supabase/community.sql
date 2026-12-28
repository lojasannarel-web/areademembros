begin;

create table if not exists public.community_entries (
  user_id uuid primary key references public.app_users(id) on delete cascade,
  entered_at timestamptz not null default now()
);

create table if not exists public.community_spins (
  user_id uuid not null references public.community_entries(user_id) on delete cascade,
  local_day date not null,
  offer text not null check (offer in ('destrava-30','manhas-com-deus-audio','escada-e-cadeira-firme')),
  spun_at timestamptz not null,
  expires_at timestamptz not null,
  checkout_clicks integer not null default 0,
  primary key (user_id, local_day)
);

create table if not exists public.community_orders (
  order_id uuid primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  offer text not null check (offer in ('destrava-30','manhas-com-deus-audio','escada-e-cadeira-firme','destrava-30-fichas')),
  origin text not null check (origin in ('community','upsell')),
  spin_date date,
  status text not null check (status in ('paid','refunded','chargedback')),
  event_at timestamptz not null,
  amount numeric(12,2),
  foreign key (user_id,spin_date) references public.community_spins(user_id,local_day)
);
create index if not exists community_orders_user_offer on public.community_orders(user_id,offer) where status='paid';
alter table public.community_entries enable row level security;
alter table public.community_spins enable row level security;
alter table public.community_orders enable row level security;
revoke all on public.community_entries,public.community_spins,public.community_orders from public,anon,authenticated;
grant select,insert,update on public.community_entries,public.community_spins,public.community_orders to service_role;

create or replace function public.community_step(p_user uuid, p_action text, p_offer text, p_checkout_enabled boolean)
returns jsonb
language plpgsql set search_path=public,pg_temp
as $$
declare
  at_time timestamptz;
  local_date date;
  entered date;
  elapsed integer;
  candidate text;
  today public.community_spins%rowtype;
  live public.community_spins%rowtype;
  owned text[];
  audio_paid_at timestamptz;
  response jsonb;
begin
  perform 1 from public.app_users where id=p_user and role='aluna' and not blocked and level>=1 for update;
  if not found then return jsonb_build_object('error','Acesso reservado às alunas.'); end if;
  at_time:=clock_timestamp();
  local_date:=(at_time at time zone 'America/Sao_Paulo')::date;
  if p_action='join' then
    insert into public.community_entries(user_id,entered_at) values(p_user,at_time) on conflict do nothing;
  end if;
  select (entered_at at time zone 'America/Sao_Paulo')::date into entered from public.community_entries where user_id=p_user;
  select coalesce(array_agg(distinct offer),'{}'),
         min(event_at) filter (where offer='manhas-com-deus-audio')
    into owned,audio_paid_at from public.community_orders where user_id=p_user and status='paid';
  elapsed:=local_date-entered;
  select * into live from public.community_spins
    where user_id=p_user and expires_at>at_time and not (offer=any(owned))
    order by spun_at desc limit 1;
  if elapsed between 1 and 7 then
    select * into today from public.community_spins where user_id=p_user and local_day=local_date;
    select offers.id into candidate
      from unnest(array['destrava-30','manhas-com-deus-audio','escada-e-cadeira-firme'])
        with ordinality as offers(id,position)
      where offers.position>=elapsed
        and not (offers.id=any(owned))
        and not exists(select 1 from public.community_spins s where s.user_id=p_user and s.offer=offers.id)
      order by offers.position limit 1;
  end if;
  if p_action='spin' then
    if today.user_id is not null then return jsonb_build_object('error','Você já girou hoje.'); end if;
    if live.user_id is not null then return jsonb_build_object('error','Seu prêmio anterior ainda está disponível.'); end if;
    if candidate is null then return jsonb_build_object('error','A roleta de hoje não está disponível.'); end if;
    insert into public.community_spins(user_id,local_day,offer,spun_at,expires_at)
      values(p_user,local_date,candidate,at_time,at_time+interval '24 hours')
      returning * into live;
  end if;
  if p_action='checkout' then
    if not p_checkout_enabled or live.user_id is null or live.offer is distinct from p_offer then
      return jsonb_build_object('error','Este desconto não está disponível.');
    end if;
    update public.community_spins set checkout_clicks=checkout_clicks+1 where user_id=p_user and local_day=live.local_day;
    return jsonb_build_object('now',at_time,'enteredOn',entered,'checkout',live.offer,'checkoutDay',live.local_day-entered);
  end if;
  response:=jsonb_build_object('now',at_time,'enteredOn',entered,'owned',owned,'audioPaidAt',audio_paid_at,
    'canSpin',candidate is not null and today.user_id is null and live.user_id is null,
    'spin',case when live.user_id is not null then jsonb_build_object('offer',live.offer,'day',live.local_day-entered,'expiresAt',live.expires_at) end);
  return response;
end;
$$;

create or replace function public.community_apply_order(p_id uuid,p_email text,p_offer text,p_origin text,
  p_status text,p_event_at timestamptz,p_order_at timestamptz,p_amount numeric)
returns boolean
language plpgsql set search_path=public,pg_temp
as $$
declare
  student uuid;
  spin_day date;
begin
  select id into student from public.app_users where email=lower(p_email) and role='aluna' for update;
  if student is null then return false; end if;
  if p_origin='community' then
    select s.local_day into spin_day from public.community_spins s
    where s.user_id=student and s.offer=p_offer and s.checkout_clicks>0
      and p_order_at>=s.spun_at and p_order_at<s.expires_at;
  end if;
  insert into public.community_orders(order_id,user_id,offer,origin,spin_date,status,event_at,amount)
    values(p_id,student,p_offer,p_origin,spin_day,p_status,p_event_at,p_amount)
  on conflict(order_id) do update set status=excluded.status,event_at=excluded.event_at,
    amount=coalesce(excluded.amount,community_orders.amount)
    where community_orders.user_id=excluded.user_id and community_orders.offer=excluded.offer
      and excluded.event_at>=community_orders.event_at
      and (community_orders.status='paid' or excluded.status<>'paid');
  return true;
end;
$$;

create or replace function public.community_report(p_offset integer)
returns jsonb
language sql set search_path=public,pg_temp
as $$
  with students as (
    select e.user_id,e.entered_at,u.name,
      (now() at time zone 'America/Sao_Paulo')::date-(e.entered_at at time zone 'America/Sao_Paulo')::date as day
    from public.community_entries e join public.app_users u on u.id=e.user_id
    order by e.entered_at desc,e.user_id limit 50 offset p_offset
  ), by_day as (
    select s.local_day-(e.entered_at at time zone 'America/Sao_Paulo')::date as day,
      count(*) as spins,sum(s.checkout_clicks) as clicks,
      sum(coalesce(o.purchases,0)) as purchases,sum(coalesce(o.revenue,0)) as revenue
    from public.community_spins s join public.community_entries e using(user_id)
    left join lateral (
      select count(*) as purchases,sum(amount) as revenue
      from public.community_orders o where o.user_id=s.user_id and o.spin_date=s.local_day and o.status='paid'
    ) o on true
    group by 1 order by 1
  )
  select jsonb_build_object(
    'total',(select count(*) from public.community_entries),
    'students',coalesce((select jsonb_agg(to_jsonb(s)-'user_id' order by s.entered_at desc,s.user_id) from students s),'[]'),
    'days',coalesce((select jsonb_agg(to_jsonb(d) order by d.day) from by_day d),'[]'),
    'unattributed',(select count(*) from public.community_orders where origin='community' and spin_date is null and status='paid')
  );
$$;

revoke all on function public.community_step(uuid,text,text,boolean) from public,anon,authenticated;
revoke all on function public.community_apply_order(uuid,text,text,text,text,timestamptz,timestamptz,numeric) from public,anon,authenticated;
revoke all on function public.community_report(integer) from public,anon,authenticated;
grant execute on function public.community_step(uuid,text,text,boolean) to service_role;
grant execute on function public.community_apply_order(uuid,text,text,text,text,timestamptz,timestamptz,numeric) to service_role;
grant execute on function public.community_report(integer) to service_role;
commit;
