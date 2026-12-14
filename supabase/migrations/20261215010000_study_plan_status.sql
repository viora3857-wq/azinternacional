-- Geração do plano em segundo plano: o registro nasce "pending" e o servidor completa depois.
alter table public.study_plans
  add column status text not null default 'ready' check (status in ('pending', 'ready', 'failed')),
  add column error_code text check (error_code is null or char_length(error_code) <= 40),
  alter column plan drop not null;

alter table public.study_plans
  add constraint study_plans_plan_when_ready check (status <> 'ready' or plan is not null);
