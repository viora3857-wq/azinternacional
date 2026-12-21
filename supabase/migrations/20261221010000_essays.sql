-- Redações corrigidas pela IA (ENEM e essay em inglês). Aluno lê e apaga as próprias;
-- texto entra pelo servidor (validado) e a correção é gravada só pelo servidor.

create table public.essays (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  kind text not null check (kind in ('enem', 'essay_en')),
  theme text not null check (char_length(theme) between 3 and 200),
  body text not null check (char_length(body) between 300 and 6000),
  result jsonb check (result is null or jsonb_typeof(result) = 'object'),
  status text not null default 'pending' check (status in ('pending', 'graded', 'failed')),
  error_code text check (error_code is null or char_length(error_code) <= 40),
  created_at timestamptz not null default now(),
  constraint essays_result_when_graded check (status <> 'graded' or result is not null)
);
create index essays_user_idx on public.essays (user_id, created_at desc);

alter table public.essays enable row level security;

create policy essays_select_self on public.essays for select to authenticated
  using (user_id = (select auth.uid()));
create policy essays_insert_self on public.essays for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy essays_delete_self on public.essays for delete to authenticated
  using (user_id = (select auth.uid()));
create policy essays_select_staff on public.essays for select to authenticated
  using (
    (select private.current_app_role()) = 'owner'
    or ((select private.current_app_role()) = 'admin' and exists (
      select 1 from public.users u
      where u.id = essays.user_id and u.school_id = (select private.current_school_id())
    ))
  );

revoke all on public.essays from anon, authenticated;
grant select, insert, delete on public.essays to authenticated;
