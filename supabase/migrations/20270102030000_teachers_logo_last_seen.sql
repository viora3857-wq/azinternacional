-- Turmas de cada professor.
create table private.teacher_classes (
  user_id uuid not null references public.users (id) on delete cascade,
  class_name text not null check (char_length(class_name) between 1 and 40),
  primary key (user_id, class_name)
);
alter table private.teacher_classes enable row level security;
revoke all on private.teacher_classes from anon, authenticated, public;

create function private.current_classes() returns setof text
language sql stable security definer set search_path = ''
as $$
  select t.class_name from private.teacher_classes t where t.user_id = (select auth.uid())
$$;
revoke all on function private.current_classes() from public;
grant execute on function private.current_classes() to authenticated;

-- Professor enxerga só a lista de alunos das próprias turmas. Nenhuma outra tabela (notas, provas,
-- redações, diplomas) é liberada a ele: a API devolve apenas contagens e médias.
create policy users_select_teacher on public.users
  for select to authenticated
  using (
    (select private.current_app_role()) = 'teacher'
    and role = 'student'
    and school_id = (select private.current_school_id())
    and class_name in (select private.current_classes())
  );

-- Último acesso na conta: as sessões são apagadas depois de vencidas e a data se perdia.
alter table public.users add column last_seen_at timestamptz;
update public.users u set last_seen_at = s.last
  from (select user_id, max(last_seen_at) as last from private.sessions group by user_id) s
 where s.user_id = u.id;
grant select (last_seen_at) on public.users to authenticated;

-- Logo da escola (imagem pequena, já reduzida no navegador).
alter table public.schools
  add column logo bytea check (octet_length(logo) <= 300000),
  add column logo_type text check (logo_type in ('image/png', 'image/jpeg', 'image/webp')),
  add column logo_updated_at timestamptz,
  add constraint schools_logo_complete
    check ((logo is null) = (logo_type is null) and (logo is null) = (logo_updated_at is null));
