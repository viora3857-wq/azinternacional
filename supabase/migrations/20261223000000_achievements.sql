-- Diplomas, certificados e resultados de provas/olimpíadas informados pelo aluno.
-- A foto do documento nunca é gravada: ficam só os campos que o aluno confirmou.
create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  kind text not null check (kind in ('diploma', 'certificate', 'olympiad', 'exam', 'other')),
  title text not null check (char_length(title) between 2 and 160),
  issuer text check (char_length(issuer) between 1 and 120),
  result text check (char_length(result) between 1 and 120),
  hours int check (hours between 1 and 10000),
  issued_on date,
  relevance text check (relevance in ('high', 'medium', 'low')),
  relevance_note text check (char_length(relevance_note) between 1 and 300),
  created_at timestamptz not null default now()
);
create index achievements_user_idx on public.achievements (user_id, created_at desc);

alter table public.achievements enable row level security;

create policy achievements_select_self on public.achievements for select to authenticated
  using (user_id = (select auth.uid()));
create policy achievements_insert_self on public.achievements for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy achievements_delete_self on public.achievements for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.achievements from anon, authenticated;
grant select, insert, delete on public.achievements to authenticated;
