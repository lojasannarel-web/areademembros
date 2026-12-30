-- Básica escrita R$14,90 (comunidade + materiais escritos, sem aulas em vídeo)
-- e Upgrade R$10 para a Completa (2026-12-29).
-- Nível 6 = Básica escrita -> máscara bit3 (8): comunidade + PDFs nível 1, sem vídeos.
-- Nível 7 = Upgrade R$10 -> com Básica antiga (bit0), escrita (bit3) ou legacy>=1,
--           libera tudo (máscara | 7). Nível 5 (upgrade antigo) segue igual.
-- Os UUIDs dos produtos novos entram por env na Vercel
-- (CAKTO_PRODUCT_BASIC_WRITTEN / CAKTO_PRODUCT_UPGRADE_10), ver lib/cakto.js.
-- Idempotente. Não altera pedidos nem acessos existentes.
alter table public.cakto_orders drop constraint if exists cakto_orders_product_level_check;
alter table public.cakto_orders add constraint cakto_orders_product_level_check check(product_level between 1 and 7);
CREATE OR REPLACE FUNCTION public.apply_cakto_order(p_id uuid, p_email text, p_name text, p_password_hash text, p_level smallint, p_status text, p_parent_ref text, p_ref_id text, p_callback uuid, p_amount numeric, p_fees numeric, p_net numeric, p_occurred_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare u public.app_users%rowtype; access_mask integer; previous_mask integer; legacy integer; was_created boolean := false;
begin
 perform pg_advisory_xact_lock(hashtext(p_email));
 select * into u from public.app_users where email=p_email for update;
 if found and u.role <> 'aluna' then return jsonb_build_object('ignored',true); end if;
 legacy:=case when u.id is null or (u.cakto_access_mask is null and u.blocked) then 0 else coalesce(u.legacy_level,u.level,0) end;
 insert into public.cakto_orders(id,email,product_level,status,parent_ref,ref_id,callback,amount,fees,producer_net,occurred_at)
 values(p_id,p_email,p_level,p_status,p_parent_ref,p_ref_id,p_callback,p_amount,p_fees,p_net,p_occurred_at)
 on conflict(id) do update set status=excluded.status,occurred_at=excluded.occurred_at,updated_at=now()
 where cakto_orders.email=excluded.email and
 (cakto_orders.occurred_at < excluded.occurred_at or (cakto_orders.occurred_at=excluded.occurred_at and excluded.status<>'paid'));
 select coalesce(bit_or(case when o.product_level=4 then 7 when o.product_level=6 then 8 when o.product_level between 1 and 3 then 1 << (o.product_level-1) else 0 end),0) into access_mask
 from public.cakto_orders o
 where o.email=p_email and o.status='paid';
 if ((access_mask & 9)<>0 or legacy>=1) and exists(select 1 from public.cakto_orders where email=p_email and status='paid' and product_level in (5,7)) then
   access_mask:=access_mask | 7;
 end if;
 if u.id is null then
   if access_mask=0 then return jsonb_build_object('ignored',true); end if;
   insert into public.app_users(name,email,password_hash,role,level,blocked,cakto_access_mask,legacy_level)
   values(p_name,p_email,p_password_hash,'aluna',case when access_mask & 4 <> 0 then 3 when access_mask & 2 <> 0 then 2 else 1 end,false,access_mask,0)
   returning * into u;
   was_created:=true;
 else
   previous_mask:=coalesce(u.cakto_access_mask,0);
   update public.app_users set cakto_access_mask=access_mask,legacy_level=legacy,
      level=greatest(1,legacy,case when access_mask & 4 <> 0 then 3 when access_mask & 2 <> 0 then 2 when access_mask & 9 <> 0 then 1 else 0 end),
      blocked=case when legacy=0 and access_mask=0 then true when access_mask<>0 and previous_mask=0 then false else blocked end
    where id=u.id returning * into u;
 end if;
 return jsonb_build_object('id',u.id,'email',u.email,'name',u.name,'created',was_created,'login_sent',u.cakto_login_sent,'active',not u.blocked,'mask',access_mask);
end;
$function$;
