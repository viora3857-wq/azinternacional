-- Fase 5: conversas de orientação vocacional e o resultado gerado pela IA.
-- Testes externos não são gravados por aluno: as buscas ficam só no cache genérico da IA.
-- Aluno lê e apaga as próprias conversas; mensagens e resultado são gravados só pelo servidor.

create table public.vocational_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  turns jsonb not null default '[]'::jsonb check (jsonb_typeof(turns) = 'array'),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  status text not null default 'active' check (status in ('active', 'finishing', 'done')),
  error_code text check (error_code is null or char_length(error_code) <= 40),
  status_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  constraint vocational_result_when_done check (status <> 'done' or result is not null)
);
create index vocational_sessions_user_idx on public.vocational_sessions (user_id, created_at desc);

alter table public.vocational_sessions enable row level security;

create policy vocational_select_self on public.vocational_sessions for select to authenticated
  using (user_id = (select auth.uid()));
create policy vocational_insert_self on public.vocational_sessions for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy vocational_delete_self on public.vocational_sessions for delete to authenticated
  using (user_id = (select auth.uid()));
-- Staff vê só o resultado pela API; a conversa é do aluno. A política dá acesso à linha,
-- e a API de staff (fase 6) deve expor apenas o resultado.
create policy vocational_select_staff on public.vocational_sessions for select to authenticated
  using (
    (select private.current_app_role()) = 'owner'
    or ((select private.current_app_role()) = 'admin' and exists (
      select 1 from public.users u
      where u.id = vocational_sessions.user_id and u.school_id = (select private.current_school_id())
    ))
  );

revoke all on public.vocational_sessions from anon, authenticated;
grant select, insert, delete on public.vocational_sessions to authenticated;
