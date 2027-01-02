create index achievements_verified_by_idx on public.achievements (verified_by)
  where verified_by is not null;
