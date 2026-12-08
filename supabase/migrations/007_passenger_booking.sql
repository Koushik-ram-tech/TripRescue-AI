-- Additive Stage 2 storage. No changes to legacy records or access policies.
alter table passenger_conversations add constraint passenger_conversation_owner unique(id,user_id,workspace_id);
create table passenger_searches (
 id uuid primary key, conversation_id uuid not null, user_id uuid not null, workspace_id uuid not null,
 conversation_version integer not null, offers jsonb not null, observed_at timestamptz not null default now(),
 foreign key(conversation_id,user_id,workspace_id) references passenger_conversations(id,user_id,workspace_id),
 unique(id,user_id,workspace_id)
);
create table passenger_checkouts (
 id uuid primary key, search_id uuid not null, user_id uuid not null, workspace_id uuid not null,
 conversation_id uuid not null, conversation_version integer not null,
 offer jsonb not null, persona text not null check(persona in ('AVERY','ROBIN')), payload_hash text not null,
 created_at timestamptz not null default now(),
 foreign key(search_id,user_id,workspace_id) references passenger_searches(id,user_id,workspace_id),
 foreign key(conversation_id,user_id,workspace_id) references passenger_conversations(id,user_id,workspace_id),
 unique(id,user_id,workspace_id)
);
create table passenger_booking_approvals (
 id uuid primary key, checkout_id uuid not null unique, user_id uuid not null, workspace_id uuid not null,
 payload_hash text not null, approved_at timestamptz not null default now(),
 foreign key(checkout_id,user_id,workspace_id) references passenger_checkouts(id,user_id,workspace_id),
 unique(id,user_id,workspace_id)
);
create table passenger_booking_attempts (
 id uuid primary key, approval_id uuid not null unique, user_id uuid not null, workspace_id uuid not null,
 offer_id text not null unique, status text not null check(status in ('SUBMITTING','UNCERTAIN','CONFIRMED')),
 provider_order_id text, result jsonb, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(approval_id,user_id,workspace_id) references passenger_booking_approvals(id,user_id,workspace_id)
);
do $$ declare t text; begin
 foreach t in array array['passenger_searches','passenger_checkouts','passenger_booking_approvals','passenger_booking_attempts'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from anon,authenticated',t);
 execute format('grant select,insert on %I to authenticated',t);
 execute format('create policy own_read on %I for select to authenticated using(user_id=actor_id() and has_access(workspace_id))',t);
 if t='passenger_booking_attempts' then
 execute format('create policy own_insert on %I for insert to authenticated with check(user_id=actor_id() and has_access(workspace_id) and status=''SUBMITTING'' and result is null and provider_order_id is null)',t);
 else
 execute format('create policy own_insert on %I for insert to authenticated with check(user_id=actor_id() and has_access(workspace_id))',t);
 end if;
 end loop;
end $$;
-- Approvals/checkout payloads are append-only; authenticated role has no UPDATE/DELETE.
insert into schema_migrations(version) values('007_passenger_booking');
