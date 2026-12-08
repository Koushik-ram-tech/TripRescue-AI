create table landing_interests(id uuid primary key,email text not null unique,agency text not null,consented_at timestamptz not null default now());
create table landing_events(id uuid primary key,event text not null check(event in ('VIEW','INTEREST')),created_at timestamptz not null default now());
revoke all on landing_interests,landing_events from anon,authenticated;
insert into schema_migrations(version) values('003_landing');
