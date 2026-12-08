-- Additive Stage 3 storage. No changes to legacy records or access policies.

-- SerpApi Google Flights search results (passenger-scoped, like passenger_searches)
create table passenger_serpapi_searches (
 id uuid primary key, conversation_id uuid not null, user_id uuid not null, workspace_id uuid not null,
 conversation_version integer not null, results jsonb not null, search_params jsonb not null,
 google_flights_url text, result_count integer not null default 0,
 observed_at timestamptz not null default now(),
 foreign key(conversation_id,user_id,workspace_id) references passenger_conversations(id,user_id,workspace_id),
 unique(id,user_id,workspace_id)
);

-- Synthetic demo sessions (tracks autonomous demo workflows for passenger conversations)
create table synthetic_demo_sessions (
 id uuid primary key, conversation_id uuid not null, user_id uuid not null, workspace_id uuid not null,
 trip_id uuid not null, case_id uuid, status text not null default 'ACTIVE'
   check(status in ('ACTIVE','CANCELLATION_DETECTED','RECOVERY_STARTED','COMPLETED')),
 reservation jsonb not null, -- fictional flight/passenger details, clearly labeled
 schedule jsonb not null default '[]', -- planned synthetic status events
 current_step integer not null default 0,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 foreign key(conversation_id,user_id,workspace_id) references passenger_conversations(id,user_id,workspace_id),
 foreign key(trip_id,workspace_id) references trips(id,workspace_id),
 unique(conversation_id) -- one active demo per conversation
);

do $$ declare t text; begin
 foreach t in array array['passenger_serpapi_searches','synthetic_demo_sessions'] loop
 execute format('alter table %I enable row level security',t);
 execute format('revoke all on %I from anon,authenticated',t);
 execute format('grant select,insert on %I to authenticated',t);
 execute format('create policy own_read on %I for select to authenticated using(user_id=actor_id() and has_access(workspace_id))',t);
 execute format('create policy own_insert on %I for insert to authenticated with check(user_id=actor_id() and has_access(workspace_id))',t);
 end loop;
 -- synthetic_demo_sessions needs update for status progression
 grant update on synthetic_demo_sessions to authenticated;
 execute 'create policy own_update on synthetic_demo_sessions for update to authenticated using(user_id=actor_id() and has_access(workspace_id)) with check(user_id=actor_id() and has_access(workspace_id))';
end $$;

insert into schema_migrations(version) values('008_serpapi_synthetic');
