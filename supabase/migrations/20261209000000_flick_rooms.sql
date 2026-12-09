create table if not exists public.flick_rooms (
  id uuid primary key,
  room_code text not null unique,
  version bigint not null default 0 check (version >= 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists flick_rooms_expires_at_idx
  on public.flick_rooms (expires_at);

alter table public.flick_rooms enable row level security;

revoke all on table public.flick_rooms from anon, authenticated;
grant select, insert, update on table public.flick_rooms to service_role;
