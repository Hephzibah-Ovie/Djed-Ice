-- Only directory identifiers and names are public; hospital contact details and
-- staff membership policies are unchanged. No public INSERT/UPDATE privileges.
begin;
create function public.onboarding_hospitals()
returns table(id uuid, name text)
language sql stable security definer set search_path = ''
as $$ select h.id, h.name from public.hospitals h order by h.name, h.id $$;
revoke all on function public.onboarding_hospitals() from public;
grant execute on function public.onboarding_hospitals() to anon, authenticated;
commit;
