-- Additive Stage 1 isolation. No existing rows or policies are changed.
create table passenger_profiles (
 user_id uuid primary key, workspace_id uuid not null unique references workspaces,
 created_at timestamptz not null default now(), unique(user_id,workspace_id)
);
create table passenger_sessions (
 token_hash text primary key, user_id uuid not null references passenger_profiles,
 expires_at timestamptz not null
);
create table passenger_conversations (
 id uuid primary key, user_id uuid not null, workspace_id uuid not null,
 state jsonb not null, version integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(user_id,workspace_id) references passenger_profiles(user_id,workspace_id)
);
alter table passenger_profiles enable row level security;
alter table passenger_conversations enable row level security;
create policy passenger_profile_read on passenger_profiles for select to authenticated
 using(user_id=actor_id() and has_access(workspace_id));
create policy passenger_conversation_read on passenger_conversations for select to authenticated
 using(user_id=actor_id() and has_access(workspace_id));
create policy passenger_conversation_insert on passenger_conversations for insert to authenticated
 with check(user_id=actor_id() and has_access(workspace_id));
create policy passenger_conversation_update on passenger_conversations for update to authenticated
 using(user_id=actor_id() and has_access(workspace_id))
 with check(user_id=actor_id() and has_access(workspace_id));
revoke all on passenger_profiles,passenger_sessions,passenger_conversations from anon,authenticated;
grant select on passenger_profiles to authenticated;
grant select,insert,update on passenger_conversations to authenticated;
create policy passenger_intake_audit on audit_logs for insert to authenticated
 with check(actor_id=public.actor_id() and has_access(workspace_id)
 and action in ('TRAVEL_INTENT_UPDATED','TRAVEL_INTENT_CONFIRMED')
 and exists(select 1 from passenger_profiles p where p.user_id=public.actor_id() and p.workspace_id=audit_logs.workspace_id));
insert into schema_migrations(version) values('005_passenger_intake');
