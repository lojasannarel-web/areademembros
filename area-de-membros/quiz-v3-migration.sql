alter table public.quiz_events drop constraint quiz_events_quiz_version_check, add constraint quiz_events_quiz_version_check check (quiz_version in (1,2,3));
