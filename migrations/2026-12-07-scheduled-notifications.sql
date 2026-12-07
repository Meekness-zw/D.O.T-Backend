-- Scheduled notifications (admin dashboard → Notifications): an announcement
-- sent automatically at a set Harare time, once or every day (optionally only
-- on some weekdays). The backend checks once a minute (src/scheduledNotifications.js).

create table if not exists public.scheduled_notifications (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  audience text not null default 'all' check (audience in ('all', 'customer', 'merchant', 'courier')),
  repeat text not null default 'daily' check (repeat in ('once', 'daily')),
  send_time text not null,            -- 'HH:MM', Harare time
  send_date date,                     -- for 'once'
  days smallint[],                    -- for 'daily': 0 = Sunday … 6 = Saturday; null = every day
  is_active boolean not null default true,
  next_run_at timestamptz,            -- when it next goes out (null when finished or paused)
  last_sent_at timestamptz,
  last_result jsonb,
  created_by_role text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists scheduled_notifications_due_idx
  on public.scheduled_notifications (next_run_at) where is_active;

alter table public.scheduled_notifications enable row level security;
