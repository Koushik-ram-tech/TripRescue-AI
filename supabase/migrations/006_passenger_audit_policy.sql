-- Repair databases that applied the initial 005 before its audit policy was added.
-- Fresh databases already have this policy. Keep the same narrow authorization:
-- a current passenger can append only their own two intake event types.
do $$ begin
 if not exists (
  select 1 from pg_policies where schemaname='public'
   and tablename='audit_logs' and policyname='passenger_intake_audit'
 ) then
  create policy passenger_intake_audit on public.audit_logs for insert to authenticated
   with check(actor_id=public.actor_id() and has_access(workspace_id)
    and action in ('TRAVEL_INTENT_UPDATED','TRAVEL_INTENT_CONFIRMED')
    and exists(select 1 from public.passenger_profiles p
     where p.user_id=public.actor_id() and p.workspace_id=audit_logs.workspace_id));
 end if;
end $$;
insert into schema_migrations(version) values('006_passenger_audit_policy');
