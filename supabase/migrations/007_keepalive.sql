-- Keep-alive: tabella a riga singola aggiornata ogni giorno da api/keepalive.ts (Vercel Cron)
-- per evitare la sospensione del progetto Supabase sul piano Free.

create table if not exists public.keepalive (
  id int primary key default 1 check (id = 1),
  last_ping timestamptz not null default now()
);
alter table public.keepalive enable row level security;

create or replace function public.keepalive_ping()
returns timestamptz
language sql security definer set search_path = public as $$
  insert into public.keepalive (id, last_ping) values (1, now())
  on conflict (id) do update set last_ping = excluded.last_ping
  returning last_ping;
$$;

revoke all on function public.keepalive_ping() from public;
grant execute on function public.keepalive_ping() to anon;
