-- Bumps comprados avulsos pela área de membros (2026-12-21)
-- 1) Compra avulsa de bump libera o nível na mesma conta, sem exigir pedido principal como pai.
-- 2) Módulos nível 2 e 3 com os PDFs no R2 privado (chave pdfs/...), travados para quem não comprou.
-- Rodar uma vez no SQL Editor do Supabase (projeto areademembros). Idempotente.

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
 where o.email=p_email and o.status='paid';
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

insert into public.modules (title, description, cover, level, sort_order)
select 'Aperta o Play + SOS Joelho e Coluna', 'Áudios guiando cada exercício e fichas para os dias em que o joelho ou a coluna acordam reclamando.', '', 2, 8
where not exists (select 1 from public.modules where title = 'Aperta o Play + SOS Joelho e Coluna');
insert into public.modules (title, description, cover, level, sort_order)
select 'Destrava Coluna + Pernas Firmes + Barriga Leve', 'Treinos de coluna em 30 dias, pernas firmes e barriga leve, mais o devocional de 365 dias e as Orações pela Família de bônus.', '', 3, 9
where not exists (select 1 from public.modules where title = 'Destrava Coluna + Pernas Firmes + Barriga Leve');
insert into public.modules (title, description, cover, level, sort_order)
select 'Meus materiais em PDF', 'Destrava 21, Biblioteca de Movimentos na Parede, Mapa das 21 Manhãs e Manhãs com Deus.', '', 1, 10
where not exists (select 1 from public.modules where title = 'Meus materiais em PDF');

insert into public.lessons (module_id, title, description, video_url, file_url, file_name, sort_order)
select m.id, v.title, '', '', 'r2:' || v.key, v.file_name, v.ord
from (values
  ('Meus materiais em PDF','Destrava 21, Desafio Completo','pdfs/01-Destrava-21-Desafio-Completo.pdf','01-Destrava-21-Desafio-Completo.pdf',1),
  ('Meus materiais em PDF','Biblioteca de Movimentos na Parede','pdfs/02-Biblioteca-de-Movimentos-na-Parede.pdf','02-Biblioteca-de-Movimentos-na-Parede.pdf',2),
  ('Meus materiais em PDF','Mapa das 21 Manhãs','pdfs/03-Mapa-das-21-Manhãs.pdf','03-Mapa-das-21-Manhãs.pdf',3),
  ('Meus materiais em PDF','Manhãs com Deus','pdfs/04-Manhãs-com-Deus.pdf','04-Manhãs-com-Deus.pdf',4),
  ('Aperta o Play + SOS Joelho e Coluna','Aperta o Play','pdfs/05-Aperta-o-Play.pdf','05-Aperta-o-Play.pdf',1),
  ('Aperta o Play + SOS Joelho e Coluna','SOS Joelho e Coluna','pdfs/06-SOS-Joelho-e-Coluna.pdf','06-SOS-Joelho-e-Coluna.pdf',2),
  ('Destrava Coluna + Pernas Firmes + Barriga Leve','Destrava Coluna em 30 Dias','pdfs/07-Destrava-Coluna-em-30-Dias.pdf','07-Destrava-Coluna-em-30-Dias.pdf',1),
  ('Destrava Coluna + Pernas Firmes + Barriga Leve','Pernas Firmes','pdfs/08-Pernas-Firmes.pdf','08-Pernas-Firmes.pdf',2),
  ('Destrava Coluna + Pernas Firmes + Barriga Leve','Barriga Leve','pdfs/09-Barriga-Leve.pdf','09-Barriga-Leve.pdf',3),
  ('Destrava Coluna + Pernas Firmes + Barriga Leve','365 Manhãs com as Mulheres da Bíblia','pdfs/10-365-Manhas-com-as-Mulheres-da-Biblia.pdf','10-365-Manhas-com-as-Mulheres-da-Biblia.pdf',4),
  ('Destrava Coluna + Pernas Firmes + Barriga Leve','30 Dias de Oração pela Família','pdfs/11-30-Dias-de-Oracao-pela-Familia.pdf','11-30-Dias-de-Oracao-pela-Familia.pdf',5)
) as v(module_title,title,key,file_name,ord)
join public.modules m on m.title = v.module_title
where not exists (select 1 from public.lessons l where l.module_id = m.id and l.file_url = 'r2:' || v.key);
