begin;
alter table policy_sections add column page_number integer check(page_number>0);
alter table policy_sections add column extraction_method text;
alter table policy_versions add column source_metadata jsonb not null default '{}';
create table recovery_investigations (
 id uuid primary key, workspace_id uuid not null, user_id uuid not null,
 session_id uuid not null references synthetic_demo_sessions(id) on delete cascade,
 case_id uuid not null references recovery_cases(id) on delete cascade,
 job_id uuid not null unique references jobs(id) on delete cascade,
 status text not null check(status in ('LLM_COMPLETED','SKIPPED','REJECTED')),
 analysis jsonb not null, created_at timestamptz not null default now(),
 foreign key(workspace_id) references workspaces(id)
);
alter table recovery_investigations enable row level security;
revoke all on recovery_investigations from anon,authenticated;
grant select on recovery_investigations to authenticated;
create policy own_investigations on recovery_investigations for select to authenticated
 using(user_id=actor_id() and has_access(workspace_id));
insert into schema_migrations(version) values('009_recovery_rag');
commit;
