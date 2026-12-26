-- Draft for the audited seven-table schema. No new API grants.
-- Existing permissive policies still determine which operations are allowed;
-- restrictive policies below must ALSO pass. Unassigned accounts fail closed.
begin;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, role, hospital_id)
  values (new.id, 'Receptionist', null) on conflict (id) do nothing;
  return new;
end;
$$;

-- Profiles currently contain no client-editable personal fields.
revoke insert, update, delete on public.profiles from public, anon, authenticated;
create policy profile_client_no_updates on public.profiles as restrictive
  for update to authenticated using (false) with check (false);
create policy profile_client_no_inserts on public.profiles as restrictive
  for insert to authenticated with check (false);

create policy hospital_boundary on public.hospitals as restrictive to authenticated
  using (id = (select p.hospital_id from public.profiles p where p.id = (select auth.uid())));
create policy doctor_boundary on public.doctors as restrictive to authenticated
  using (hospital_id = (select p.hospital_id from public.profiles p where p.id = (select auth.uid())));
create policy patient_boundary on public.patients as restrictive to authenticated
  using (hospital_id = (select p.hospital_id from public.profiles p where p.id = (select auth.uid())));

-- The patient must be visible in this hospital and the clinician must be
-- visible through doctors RLS (own clinician record, or hospital admin).
-- Omitting WITH CHECK on an ALL policy reuses USING for proposed rows.
create policy appointment_boundary on public.appointments as restrictive to authenticated
  using (exists (select 1 from public.patients p where p.id = appointments.patient_id)
     and exists (select 1 from public.doctors d where d.id = appointments.doctor_id));
create policy report_boundary on public.ai_reports as restrictive to authenticated
  using (exists (select 1 from public.patients p where p.id = ai_reports.patient_id)
     and exists (select 1 from public.doctors d where d.id = ai_reports.doctor_id));
create policy usage_boundary on public.ai_usage as restrictive to authenticated
  using (hospital_id = (select p.hospital_id from public.profiles p where p.id = (select auth.uid()))
     and exists (select 1 from public.doctors d where d.id = ai_usage.doctor_id));

-- Replace unconditional policies; the narrower appointment policies remain.
drop policy "authenticated users can create appointments" on public.appointments;
drop policy "authenticated users can update appointments" on public.appointments;
drop policy "authenticated users can view appointments" on public.appointments;
drop policy patients_insert on public.patients;
drop policy patients_simple_insert on public.patients;
alter policy patients_select on public.patients using
  (hospital_id = (select p.hospital_id from public.profiles p where p.id = (select auth.uid())));
commit;
