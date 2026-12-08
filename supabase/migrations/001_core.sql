-- Apply as the database owner. Application transactions SET LOCAL ROLE authenticated.
create table if not exists schema_migrations(version text primary key, applied_at timestamptz not null default now());
create or replace function public.actor_id() returns uuid language sql stable as $$
 select nullif(current_setting('app.actor_id',true),'')::uuid
$$;
create table workspaces(id uuid primary key, name text not null);
create table workspace_members(workspace_id uuid not null references workspaces, user_id uuid not null, role text not null check(role in ('admin','agent_operator','viewer')), primary key(workspace_id,user_id));
create or replace function public.has_access(w uuid, writing boolean default false) returns boolean language sql stable security definer set search_path=public as $$
 select w=nullif(current_setting('app.workspace_id',true),'')::uuid and exists(select 1 from workspace_members where workspace_id=w and user_id=actor_id() and (not writing or role in ('admin','agent_operator')))
$$;
create or replace function public.is_admin(w uuid) returns boolean language sql stable security definer set search_path=public as $$
 select w=nullif(current_setting('app.workspace_id',true),'')::uuid and exists(select 1 from workspace_members where workspace_id=w and user_id=actor_id() and role='admin')
$$;
create table trips(
 id uuid primary key, workspace_id uuid not null references workspaces, label text not null, flight_number text not null,
 origin text not null, destination text not null, departure timestamptz not null, arrival timestamptz not null,
 domestic boolean not null, carrier_country text not null, codeshare boolean not null default false, connection boolean not null default false,
 mode text not null check(mode in ('SIMULATED','TEST_DATA','LIVE')), max_price integer check(max_price>=0), latest_arrival timestamptz,
 status text not null default 'SCHEDULED' check(status in ('SCHEDULED','DELAYED','CANCELLED','DEPARTED','ARRIVED')),
 observed_at timestamptz, observation_source text, created_at timestamptz not null default now(),
 check(arrival>departure), check(origin<>destination), unique(id,workspace_id)
);
create table observations(
 id uuid primary key, workspace_id uuid not null references workspaces, trip_id uuid not null, external_id text not null,
 status text not null, observed_at timestamptz not null, source text not null, mode text not null, evidence jsonb not null,
 created_at timestamptz not null default now(), foreign key(trip_id,workspace_id) references trips(id,workspace_id) on delete cascade,
 unique(workspace_id,source,external_id)
);
create table recovery_cases(
 id uuid primary key, workspace_id uuid not null references workspaces, trip_id uuid not null,
 status text not null default 'OPEN' check(status in ('OPEN','NEEDS_INFORMATION','UNDER_REVIEW','AWAITING_APPROVAL','FOLLOW_UP','RESOLVED')),
 facts jsonb not null default '{"noticeAt":null,"cause":"UNKNOWN","bookingChannel":"UNKNOWN"}', assessment jsonb,
 version integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(trip_id,workspace_id) references trips(id,workspace_id) on delete cascade, unique(trip_id), unique(id,workspace_id)
);
create table proposals(
 id uuid primary key,workspace_id uuid not null,case_id uuid not null,
 version integer not null default 1, payload jsonb not null, payload_hash text not null,
 status text not null default 'PENDING' check(status in ('PENDING','APPROVED','REJECTED','SUPERSEDED')),
 decided_by uuid, decided_at timestamptz, created_at timestamptz not null default now(),
 foreign key(case_id,workspace_id) references recovery_cases(id,workspace_id) on delete cascade, unique(id,workspace_id)
);
create unique index one_pending_proposal on proposals(case_id) where status='PENDING';
create table approvals(
 id uuid primary key,workspace_id uuid not null,proposal_id uuid not null,proposal_version integer not null,payload_hash text not null,
 decision text not null check(decision in ('APPROVED','REJECTED')),actor_id uuid not null,created_at timestamptz not null default now(),
 foreign key(proposal_id,workspace_id) references proposals(id,workspace_id) on delete cascade, unique(proposal_id,proposal_version)
);
create table followups(
 id uuid primary key,workspace_id uuid not null,case_id uuid not null,reason text not null,due_at timestamptz not null,
 status text not null default 'PENDING' check(status in ('PENDING','DONE','OVERDUE')),created_at timestamptz not null default now(),
 foreign key(case_id,workspace_id) references recovery_cases(id,workspace_id) on delete cascade,unique(case_id,reason)
);
create table jobs(
 id uuid primary key,workspace_id uuid not null references workspaces,trip_id uuid not null,created_by uuid not null,
 kind text not null, dedupe_key text not null unique, status text not null default 'PENDING' check(status in ('PENDING','RUNNING','DONE','FAILED')),
 attempts integer not null default 0, max_attempts integer not null default 3, available_at timestamptz not null default now(),
 lease_until timestamptz,lease_token uuid,error_code text,created_at timestamptz not null default now(),
 foreign key(trip_id,workspace_id) references trips(id,workspace_id) on delete cascade
);
create index jobs_ready on jobs(status,available_at);
create table audit_logs(
 id uuid primary key,workspace_id uuid not null references workspaces,case_id uuid,actor_id uuid not null,
 action text not null,detail jsonb not null default '{}',created_at timestamptz not null default now()
);
create index case_timeline on audit_logs(workspace_id,case_id,created_at);
create table agent_runs(
 id uuid primary key,workspace_id uuid not null references workspaces,case_id uuid,kind text not null,status text not null,
 latency_ms integer not null,tokens integer not null default 0,model text,estimated_cost numeric, error_code text,
 created_at timestamptz not null default now()
);
create table leads(
 id uuid primary key,workspace_id uuid not null references workspaces,company text not null,volume integer not null check(volume>=0),
 pain text not null,qualification text not null,draft text not null,created_at timestamptz not null default now()
);
create table policy_versions(id text primary key,title text not null,url text not null,revision text not null,effective_date date not null,sha256 text,reviewed_at timestamptz,status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','SUPERSEDED')));
create table policy_sections(id text primary key,version_id text not null references policy_versions,clause text not null,body text not null,search_vector tsvector generated always as(to_tsvector('english',body)) stored);
create index policy_search on policy_sections using gin(search_vector);
-- Owner-only tables; provider usage is global, atomic, and not user-writable.
create table provider_usage(provider text not null,period text not null,used integer not null,primary key(provider,period));
create table provider_cache(cache_key text primary key,data jsonb not null,expires_at timestamptz not null);
create table rate_limits(bucket text primary key,used integer not null,expires_at timestamptz not null);

alter table workspaces enable row level security;
alter table workspace_members enable row level security;
create policy workspace_read on workspaces for select to authenticated using(has_access(id));
create policy member_read on workspace_members for select to authenticated using(user_id=actor_id() or is_admin(workspace_id));
-- Membership administration is provisioned offline by the owner, never self-service.
do $$ declare t text; begin
 foreach t in array array['trips','observations','recovery_cases','proposals','approvals','followups','jobs','audit_logs','agent_runs','leads'] loop
  execute format('alter table %I enable row level security',t);
  execute format('create policy tenant_read on %I for select to authenticated using (has_access(workspace_id))',t);
  execute format('create policy tenant_insert on %I for insert to authenticated with check (has_access(workspace_id,true))',t);
  if t not in ('audit_logs','approvals','observations') then
   execute format('create policy tenant_update on %I for update to authenticated using(has_access(workspace_id,true)) with check(has_access(workspace_id,true))',t);
  end if;
  if t in ('trips','recovery_cases','proposals','followups','jobs','agent_runs','leads') then
   execute format('create policy tenant_delete on %I for delete to authenticated using(is_admin(workspace_id))',t);
  end if;
 end loop;
end $$;
alter table policy_versions enable row level security;
alter table policy_sections enable row level security;
create policy active_versions on policy_versions for select to authenticated using(status='ACTIVE');
create policy active_sections on policy_sections for select to authenticated using(exists(select 1 from policy_versions where id=version_id and status='ACTIVE'));
grant usage on schema public to authenticated;
grant select on workspaces,workspace_members,policy_versions,policy_sections to authenticated;
grant select,insert,update,delete on trips,recovery_cases,proposals,followups,jobs,agent_runs,leads to authenticated;
grant select,insert on observations,approvals,audit_logs to authenticated;
-- Supabase's default grants must not expose owner-only tables or draft policies.
revoke all on provider_usage,provider_cache,rate_limits,schema_migrations from anon,authenticated;
revoke all on all tables in schema public from anon;
insert into schema_migrations(version) values('001_core');
