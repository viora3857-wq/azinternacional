-- Escolas: domínio passa a ser opcional; e-mails avulsos liberados (ex.: alunos com Gmail);
-- código de desconto por escola, visível só ao owner (schema private, acesso só pela API).

alter table public.schools alter column email_domain drop not null;

create table public.school_allowed_emails (
  email text primary key
    check (email = lower(email) and length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+$'),
  school_id uuid not null references public.schools (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index school_allowed_emails_school_idx on public.school_allowed_emails (school_id);
-- RLS ligado e sem policies: só a API (papel do sistema) lê e grava.
alter table public.school_allowed_emails enable row level security;
revoke all on public.school_allowed_emails from anon, authenticated;

create table private.school_discount_codes (
  school_id uuid primary key references public.schools (id) on delete cascade,
  code text not null unique check (code ~ '^[A-Z0-9-]{6,32}$'),
  percent int not null check (percent between 1 and 100),
  created_at timestamptz not null default now()
);

-- Escolas que já existiam ganham um código (10%), editável depois.
insert into private.school_discount_codes (school_id, code, percent)
select id, 'LOFY-' || upper(substr(md5(gen_random_uuid()::text), 1, 8)), 10
from public.schools
on conflict do nothing;

alter table private.school_discount_codes enable row level security;
