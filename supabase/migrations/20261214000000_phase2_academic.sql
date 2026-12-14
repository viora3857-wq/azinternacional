-- Fase 2: boletins, credenciais, faculdades salvas e controle de uso da IA.
-- A foto do boletim NUNCA é gravada: só as notas que o aluno confirmou.

create table public.report_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 60),
  scale_max numeric not null check (scale_max > 0 and scale_max <= 1000),
  terms int not null check (terms between 1 and 6),
  subjects jsonb not null check (jsonb_typeof(subjects) = 'array' and jsonb_array_length(subjects) between 1 and 30),
  created_at timestamptz not null default now()
);
create index report_cards_user_idx on public.report_cards (user_id, created_at desc);

create table public.credentials (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  kind text not null check (kind in ('ENEM', 'TOEFL', 'IELTS', 'CAMBRIDGE', 'SAT')),
  score numeric not null check (score >= 0 and score <= 1600),
  taken_on date not null,
  created_at timestamptz not null default now()
);
create index credentials_user_idx on public.credentials (user_id);

create table public.saved_universities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.users (id) on delete cascade,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now()
);
create index saved_universities_user_idx on public.saved_universities (user_id, created_at desc);

-- Controle de custo da IA: tokens por aluno por dia.
create table private.ai_usage (
  user_id uuid not null references public.users (id) on delete cascade,
  day date not null,
  tokens int not null default 0 check (tokens >= 0),
  primary key (user_id, day)
);

-- Cache de respostas da IA para entradas iguais (nunca guarda dado pessoal: só buscas genéricas).
create table private.ai_cache (
  key text primary key,
  value jsonb not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index ai_cache_expires_idx on private.ai_cache (expires_at);

alter table public.report_cards enable row level security;
alter table public.credentials enable row level security;
alter table public.saved_universities enable row level security;
alter table private.ai_usage enable row level security;
alter table private.ai_cache enable row level security;

-- Mesmo padrão nas três tabelas: o aluno lê, cria e apaga só o que é dele;
-- admin lê o da própria escola; owner lê tudo. Ninguém altera registro de outro.
do $$
declare t text;
begin
  foreach t in array array['report_cards', 'credentials', 'saved_universities'] loop
    execute format($f$
      create policy %1$s_select_self on public.%1$s for select to authenticated
        using (user_id = (select auth.uid()));
      create policy %1$s_insert_self on public.%1$s for insert to authenticated
        with check (user_id = (select auth.uid()));
      create policy %1$s_delete_self on public.%1$s for delete to authenticated
        using (user_id = (select auth.uid()));
      create policy %1$s_select_staff on public.%1$s for select to authenticated
        using (
          (select private.current_app_role()) = 'owner'
          or ((select private.current_app_role()) = 'admin' and exists (
            select 1 from public.users u
            where u.id = %1$s.user_id and u.school_id = (select private.current_school_id())
          ))
        );
    $f$, t);
  end loop;
end
$$;

revoke all on public.report_cards, public.credentials, public.saved_universities from anon, authenticated;
revoke all on private.ai_usage, private.ai_cache from anon, authenticated, public;
grant select, insert, delete on public.report_cards, public.credentials, public.saved_universities to authenticated;
