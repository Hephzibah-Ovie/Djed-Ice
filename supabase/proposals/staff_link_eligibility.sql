-- Review only. Not an automatic migration. No account, profile, or staff writes.
-- Prior audit: profiles are self-readable; doctors.doctor_user_id is globally unique.
-- Before approval verify these constraints/policies and function ownership in the target project.
begin;
create function public.staff_link_eligibility(staff_id uuid, profile_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when lower(btrim(s.role)) not in ('admin','doctor','nurse','receptionist')
        or lower(btrim(s.role)) is distinct from lower(btrim(candidate.role)) then 'blocked'
      when s.doctor_user_id = candidate.id then 'already_linked'
      when s.doctor_user_id is not null or exists (
        select 1 from public.doctors other
        where other.doctor_user_id = candidate.id and other.id <> s.id
      ) then 'blocked'
      else 'eligible'
    end
    from public.profiles actor
    join public.doctors s on s.hospital_id = actor.hospital_id and s.id = staff_id
    join public.profiles candidate on candidate.hospital_id = actor.hospital_id and candidate.id = profile_id
    where actor.id = auth.uid() and actor.role = 'Admin' and actor.hospital_id is not null
  ), 'unavailable');
$$;
revoke all on function public.staff_link_eligibility(uuid, uuid) from public, anon, authenticated;
grant execute on function public.staff_link_eligibility(uuid, uuid) to authenticated;
commit;
