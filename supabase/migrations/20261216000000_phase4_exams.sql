-- Fase 4: provas geradas pela IA e corrigidas (objetivas sem IA, dissertativas pela IA).
-- O gabarito fica em "exam" e só é devolvido ao aluno depois da correção (a API filtra).
-- Alunos só leem e apagam as próprias provas; geração e correção são gravadas pelo servidor.

create table public.exams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  request jsonb not null check (jsonb_typeof(request) = 'object'),
  exam jsonb check (exam is null or jsonb_typeof(exam) = 'object'),
  answers jsonb check (answers is null or jsonb_typeof(answers) = 'array'),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  status text not null default 'pending'
    check (status in ('pending', 'failed', 'ready', 'grading', 'graded')),
  error_code text check (error_code is null or char_length(error_code) <= 40),
  status_at timestamptz not null default now(),
  graded_at timestamptz,
  created_at timestamptz not null default now(),
  constraint exams_exam_when_ready check (status in ('pending', 'failed') or exam is not null),
  constraint exams_result_when_graded check (status <> 'graded' or (result is not null and answers is not null))
);
create index exams_user_idx on public.exams (user_id, created_at desc);

alter table public.exams enable row level security;

create policy exams_select_self on public.exams for select to authenticated
  using (user_id = (select auth.uid()));
create policy exams_insert_self on public.exams for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy exams_delete_self on public.exams for delete to authenticated
  using (user_id = (select auth.uid()));
create policy exams_select_staff on public.exams for select to authenticated
  using (
    (select private.current_app_role()) = 'owner'
    or ((select private.current_app_role()) = 'admin' and exists (
      select 1 from public.users u
      where u.id = exams.user_id and u.school_id = (select private.current_school_id())
    ))
  );

revoke all on public.exams from anon, authenticated;
-- Sem UPDATE para o aluno: respostas, notas e status são gravados só pelo servidor.
grant select, insert, delete on public.exams to authenticated;
