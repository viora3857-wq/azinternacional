-- Ferramentas da escola: turma dos alunos e conferência de diplomas.

alter table public.users
  add column class_name text check (char_length(class_name) between 1 and 40);
grant select (class_name) on public.users to authenticated;

-- Turma informada pela escola antes de o aluno criar a conta.
alter table public.school_allowed_emails
  add column class_name text check (char_length(class_name) between 1 and 40);

create function private.set_class_from_roster() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.class_name is null and new.school_id is not null then
    select a.class_name into new.class_name from public.school_allowed_emails a
     where a.email = new.email and a.school_id = new.school_id;
  end if;
  return new;
end
$$;
revoke all on function private.set_class_from_roster() from public;
create trigger users_class_from_roster before insert on public.users
  for each row execute function private.set_class_from_roster();

-- Conferência: a escola só enxerga o documento depois que o aluno pede.
alter table public.achievements
  add column verification text not null default 'none'
    check (verification in ('none', 'requested', 'verified', 'rejected')),
  add column verified_at timestamptz,
  add column verified_by uuid references public.users (id) on delete set null;

create policy achievements_select_staff on public.achievements for select to authenticated
  using (
    verification <> 'none' and (
      (select private.current_app_role()) = 'owner'
      or ((select private.current_app_role()) = 'admin' and exists (
        select 1 from public.users u
        where u.id = achievements.user_id and u.school_id = (select private.current_school_id())
      ))
    )
  );

-- O aluno não pode gravar um documento já "verificado": essas colunas são só do servidor.
revoke insert on public.achievements from authenticated;
grant insert (user_id, kind, title, issuer, result, hours, issued_on, relevance, relevance_note)
  on public.achievements to authenticated;
