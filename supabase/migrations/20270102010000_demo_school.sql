-- Escola de demonstração: dados fictícios, separada dos números das escolas reais.
alter table public.schools add column is_demo boolean not null default false;
-- No máximo uma.
create unique index schools_single_demo_idx on public.schools (is_demo) where is_demo;
