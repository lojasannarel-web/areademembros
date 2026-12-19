-- Área de Membros Desafio Pilates Cristão
-- Cole este arquivo inteiro no SQL Editor do Supabase e rode uma vez.
-- Cria tabelas, índices, segurança e o bucket privado de arquivos.
-- O app acessa tudo pelo servidor com a service role key.
-- Nenhuma tabela fica aberta para a chave pública anon.

create extension if not exists pgcrypto;

-- Usuários: admin e alunas. Senha sempre com hash scrypt, nunca texto puro.
create table if not exists public.app_users (
  id uuid primary key default gen_random_uuid(),
  name text not null default 'Aluna',
  email text not null unique,
  password_hash text not null,
  role text not null default 'aluna' check (role in ('admin', 'aluna')),
  level int not null default 1 check (level in (1, 2, 3)),
  blocked boolean not null default false,
  phone text not null default '',
  created_at timestamptz not null default now()
);

-- Sessões de login. Guarda só o hash do token do cookie.
create table if not exists public.app_sessions (
  token_hash text primary key,
  user_id uuid not null references public.app_users(id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists app_sessions_user_idx on public.app_sessions (user_id);
create index if not exists app_sessions_expires_idx on public.app_sessions (expires_at);

-- Módulos, cada um com nível de acesso da escada.
create table if not exists public.modules (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  cover text not null default '',
  level int not null default 1 check (level in (1, 2, 3)),
  sort_order int not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists modules_order_idx on public.modules (sort_order);

-- Aulas. video_url e file_url guardam link externo ou storage:caminho no bucket.
create table if not exists public.lessons (
  id uuid primary key default gen_random_uuid(),
  module_id uuid not null references public.modules(id) on delete cascade,
  title text not null,
  description text not null default '',
  video_url text not null default '',
  file_url text not null default '',
  file_name text not null default '',
  sort_order int not null default 1,
  created_at timestamptz not null default now()
);
create index if not exists lessons_module_idx on public.lessons (module_id, sort_order);

-- Progresso: uma linha por aula concluída.
create table if not exists public.progress (
  user_id uuid not null references public.app_users(id) on delete cascade,
  lesson_id uuid not null references public.lessons(id) on delete cascade,
  done_at timestamptz not null default now(),
  primary key (user_id, lesson_id)
);
create index if not exists progress_user_idx on public.progress (user_id);

-- Segurança: RLS ligado e sem política pública.
-- Só a service role, usada no servidor, consegue ler e escrever.
alter table public.app_users enable row level security;
alter table public.app_sessions enable row level security;
alter table public.modules enable row level security;
alter table public.lessons enable row level security;
alter table public.progress enable row level security;

-- Bucket privado para capas, PDFs e vídeos curtos.
-- Vídeo longo vai por link do YouTube não listado ou Vimeo.
-- Limite de 50 MB por arquivo, que é o teto do plano gratuito.
insert into storage.buckets (id, name, public, file_size_limit)
values ('area-membros', 'area-membros', false, 52428800)
on conflict (id) do update
  set public = false,
      file_size_limit = 52428800;

-- Módulos iniciais da escada. Rodar de novo não duplica.
insert into public.modules (id, title, description, cover, level, sort_order) values
  ('11111111-1111-4111-8111-111111111111', 'Destrava 21', 'Suas 21 manhãs de pilates em pé na parede, com versículo e oração curta.', '/kit.png', 1, 1),
  ('22222222-2222-4222-8222-222222222222', 'Biblioteca de Movimentos na Parede', 'Cada exercício passo a passo, com adaptação para joelho e coluna.', '', 1, 2),
  ('33333333-3333-4333-8333-333333333333', 'Manhãs com Deus', 'Um versículo e uma oração curta para cada manhã.', '', 1, 3),
  ('44444444-4444-4444-8444-444444444444', 'Aperta o Play e SOS Joelho e Coluna', 'Áudios guiando cada exercício e fichas para os dias mais travados.', '', 2, 4),
  ('55555555-5555-4555-8555-555555555555', 'Pacote Completo', 'Destrava Coluna em 30 Dias, Pernas Firmes, Barriga Leve e os presentes devocionais.', '', 3, 5)
on conflict (id) do nothing;
