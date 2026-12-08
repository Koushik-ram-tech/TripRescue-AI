create table recovery_options(
 case_id uuid not null,workspace_id uuid not null,offer_id text not null,option_data jsonb not null,
 fetched_at timestamptz not null default now(),expires_at timestamptz not null,
 primary key(case_id,offer_id),foreign key(case_id,workspace_id) references recovery_cases(id,workspace_id) on delete cascade
);
alter table recovery_options enable row level security;
create policy option_read on recovery_options for select to authenticated using(has_access(workspace_id));
create policy option_insert on recovery_options for insert to authenticated with check(has_access(workspace_id,true));
create policy option_update on recovery_options for update to authenticated using(has_access(workspace_id,true)) with check(has_access(workspace_id,true));
grant select,insert,update on recovery_options to authenticated;
revoke all on recovery_options from anon;
alter table leads add column followup_due_at timestamptz not null default now()+interval '24 hours';
alter table leads add column followup_status text not null default 'PENDING' check(followup_status in ('PENDING','OVERDUE','DONE'));
insert into schema_migrations(version) values('004_recovery_options');
