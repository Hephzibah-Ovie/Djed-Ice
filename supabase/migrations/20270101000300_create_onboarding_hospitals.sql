-- Resolve onboarding choices inside the same transaction as signup/metadata save.
-- This creates directory entries, never memberships or staff permissions.
begin;

-- A registrant's personal email is not the hospital's contact address.
alter table public.hospitals alter column email drop not null;
alter table public.hospitals add column onboarding_creator_id uuid unique;
-- Intentionally fail on pre-existing duplicates instead of merging any tenants.
create unique index hospitals_onboarding_name_uq on public.hospitals
  (lower(btrim(regexp_replace(name, '[[:space:]]+', ' ', 'g'))));

create function public.resolve_onboarding_hospital() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  choice jsonb := new.raw_user_meta_data->'requested_hospital';
  label text;
  resolved_id uuid;
begin
  if choice is null or choice = 'null'::jsonb then return new; end if;
  if tg_op = 'UPDATE' then
    if choice is not distinct from old.raw_user_meta_data->'requested_hospital' then return new; end if;
  end if;
  if jsonb_typeof(choice) <> 'object' then raise exception 'Invalid hospital choice'; end if;
  if choice ? 'id' then
    select h.id, h.name into strict resolved_id, label from public.hospitals h
      where h.id = (choice->>'id')::uuid;
  else
    if jsonb_typeof(choice->'name') is distinct from 'string' then raise exception 'Invalid hospital name'; end if;
    label := btrim(regexp_replace(choice->>'name', '[[:space:]]+', ' ', 'g'));
    if length(label) not between 2 and 120 or label ~ '[[:cntrl:]]' then raise exception 'Invalid hospital name'; end if;
    select h.id,h.name into resolved_id,label from public.hospitals h
      where lower(btrim(regexp_replace(h.name,'[[:space:]]+',' ','g'))) = lower(label);
    if not found then
      label := btrim(regexp_replace(choice->>'name','[[:space:]]+',' ','g'));
      insert into public.hospitals(name,onboarding_creator_id) values(label,new.id)
        on conflict (lower(btrim(regexp_replace(name,'[[:space:]]+',' ','g')))) do nothing;
      select h.id,h.name into strict resolved_id,label from public.hospitals h
        where lower(btrim(regexp_replace(h.name,'[[:space:]]+',' ','g'))) = lower(label);
    end if;
  end if;
  new.raw_user_meta_data := new.raw_user_meta_data || jsonb_build_object(
    'requested_hospital',jsonb_build_object('id',resolved_id),'requested_hospital_label',label);
  return new;
end;
$$;
revoke all on function public.resolve_onboarding_hospital() from public, anon, authenticated;
create trigger resolve_onboarding_hospital before insert or update of raw_user_meta_data on auth.users
  for each row execute function public.resolve_onboarding_hospital();
commit;
