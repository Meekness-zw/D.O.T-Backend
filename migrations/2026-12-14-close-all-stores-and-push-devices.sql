-- Platform-wide switches set from the admin dashboard.
-- stores_closed: { "closed": true|false, "message": "..." } — "Close all stores".
-- Read by the backend every 15 seconds (src/platformSettings.js).

create table if not exists public.platform_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

alter table public.platform_settings enable row level security;

-- Push notifications to every phone an account is signed in on, not just the
-- last one (user_profiles.push_token keeps holding the latest, as before).
-- Used for the DOT team's order alerts (src/teamOrderAlert.js).
create table if not exists public.user_push_tokens (
  token text primary key,
  user_id uuid not null references public.user_profiles(id) on delete cascade,
  role text,
  updated_at timestamptz not null default now()
);

create index if not exists user_push_tokens_user_id_idx on public.user_push_tokens(user_id);

alter table public.user_push_tokens enable row level security;
