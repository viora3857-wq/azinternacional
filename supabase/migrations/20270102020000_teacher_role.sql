-- Sozinho num arquivo: um valor novo de enum só pode ser usado depois do commit.
alter type public.user_role add value if not exists 'teacher' before 'admin';
