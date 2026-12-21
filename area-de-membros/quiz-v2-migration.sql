alter table public.quiz_events alter column answer type numeric using answer::numeric;
alter table public.quiz_events add column if not exists quiz_version smallint not null default 1 check (quiz_version in (1,2));
