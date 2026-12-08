alter table policy_versions add column reviewed_by text;
alter table policy_versions add constraint activation_requires_review check(status<>'ACTIVE' or (sha256 ~ '^[0-9a-f]{64}$' and reviewed_at is not null and reviewed_by is not null));
alter table agent_runs alter column tokens drop not null;
alter table agent_runs alter column tokens drop default;
create table workflow_alerts(id uuid primary key,code text not null,created_at timestamptz not null default now());
revoke all on workflow_alerts from anon,authenticated;
insert into schema_migrations(version) values('002_policy_integrity');
