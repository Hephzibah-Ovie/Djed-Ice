-- Run only against a disposable LOCAL copy of the audited schema after migration.
-- Requires a fixture-provisioning role. All fixtures roll back.
\set ON_ERROR_STOP on
begin;
insert into public.hospitals(id,name,email) values
 ('10000000-0000-4000-8000-000000000001','Test A','a@example.invalid'),
 ('10000000-0000-4000-8000-000000000002','Test B','b@example.invalid');
insert into auth.users(id,raw_user_meta_data) values
 ('20000000-0000-4000-8000-000000000001','{"role":"Admin"}');
do $$ begin
 if not exists(select from public.profiles where id='20000000-0000-4000-8000-000000000001'
    and role='Receptionist' and hospital_id is null) then raise exception 'unsafe signup'; end if;
end $$;
update public.profiles set role='Admin',hospital_id='10000000-0000-4000-8000-000000000001'
 where id='20000000-0000-4000-8000-000000000001';
insert into public.doctors(id,hospital_id,full_name,email,role)
 select ('30000000-0000-4000-8000-00000000000'||i)::uuid,
 ('10000000-0000-4000-8000-00000000000'||i)::uuid,'Test Doctor',i||'@example.invalid','Doctor'
 from generate_series(1,2) i;
insert into public.patients(id,hospital_id,full_name,phone,gender,date_of_birth)
 select ('40000000-0000-4000-8000-00000000000'||i)::uuid,
 ('10000000-0000-4000-8000-00000000000'||i)::uuid,'Test Patient','000','Other',date '2000-01-01'
 from generate_series(1,2) i;
insert into public.appointments(patient_id,doctor_id,visit_reason,priority,status)
 values ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000002','Synthetic','Normal','Scheduled');
set local role authenticated;
select set_config('request.jwt.claim.sub','20000000-0000-4000-8000-000000000001',true);
do $$ begin
 if not exists(select from public.patients where id='40000000-0000-4000-8000-000000000001')
 or exists(select from public.patients where id='40000000-0000-4000-8000-000000000002')
 or exists(select from public.appointments where patient_id='40000000-0000-4000-8000-000000000002')
 then raise exception 'tenant visibility mismatch'; end if;
 update public.appointments set status='Test' where patient_id='40000000-0000-4000-8000-000000000002';
 if found then raise exception 'foreign appointment updated'; end if;
 insert into public.appointments(patient_id,doctor_id,visit_reason,priority,status)
 values ('40000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001','Synthetic','Normal','Scheduled');
 begin
   insert into public.appointments(patient_id,doctor_id,visit_reason,priority,status)
   values ('40000000-0000-4000-8000-000000000002','30000000-0000-4000-8000-000000000001','Synthetic','Normal','Scheduled');
   raise exception 'foreign patient accepted';
 exception when insufficient_privilege then null; end;
 begin
   update public.profiles set hospital_id='10000000-0000-4000-8000-000000000002' where id=auth.uid();
   if found then raise exception 'membership editable'; end if;
 exception when insufficient_privilege then null; end;
end $$;
rollback;
