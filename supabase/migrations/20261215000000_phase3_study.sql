-- Fase 3: planos de estudo gerados pela IA, com progresso marcado pelo aluno.
-- Explicações e slides de tópicos NÃO são gravados por aluno: ficam só no cache genérico da IA.

create table public.study_plans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  request jsonb not null check (jsonb_typeof(request) = 'object'),
  plan jsonb not null check (jsonb_typeof(plan) = 'object'),
  done jsonb not null default '[]'::jsonb check (jsonb_typeof(done) = 'array'),
  created_at timestamptz not null default now()
);
create index study_plans_user_idx on public.study_plans (user_id, created_at desc);

alter table public.study_plans enable row level security;

create policy study_plans_select_self on public.study_plans for select to authenticated
  using (user_id = (select auth.uid()));
create policy study_plans_insert_self on public.study_plans for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy study_plans_delete_self on public.study_plans for delete to authenticated
  using (user_id = (select auth.uid()));
-- Só o progresso pode mudar, e só pelo dono.
create policy study_plans_update_self on public.study_plans for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy study_plans_select_staff on public.study_plans for select to authenticated
  using (
    (select private.current_app_role()) = 'owner'
    or ((select private.current_app_role()) = 'admin' and exists (
      select 1 from public.users u
      where u.id = study_plans.user_id and u.school_id = (select private.current_school_id())
    ))
  );

revoke all on public.study_plans from anon, authenticated;
grant select, insert, delete on public.study_plans to authenticated;
grant update (done) on public.study_plans to authenticated;
