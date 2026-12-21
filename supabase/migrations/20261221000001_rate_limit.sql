/**
 * DB-backed rate limiting for sign-in, activation, invitation and other
 * abuse-prone endpoints (Batch 1). Replaces the in-memory limiter.
 *
 * Race-safe via advisory lock on the key hash. Events older than the max
 * window are purged opportunistically and by purge_rate_limit_events().
 */

create table if not exists public.rate_limit_events (
  key_hash text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_events_key_hash_created_at_idx
  on public.rate_limit_events (key_hash, created_at desc);

create index if not exists rate_limit_events_created_at_idx
  on public.rate_limit_events (created_at);

alter table public.rate_limit_events enable row level security;

-- No policies: no access for anon/authenticated. Service role bypasses RLS.
revoke all on table public.rate_limit_events from public, anon, authenticated;

create or replace function public.consume_rate_limit(
  p_key_hash text,
  p_limit int,
  p_window_seconds int
)
returns table(allowed boolean, retry_after_seconds int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_window interval;
  v_cutoff timestamptz;
  v_count int;
  v_oldest timestamptz;
  v_retry int;
  v_lock_key bigint;
begin
  if p_key_hash is null or length(trim(p_key_hash)) = 0 then
    raise exception 'rate limit key required';
  end if;
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'rate limit parameters invalid';
  end if;

  v_window := make_interval(secs => p_window_seconds);
  v_cutoff := v_now - v_window;
  -- Advisory lock per key to make the check+insert race-safe.
  v_lock_key := hashtextextended(p_key_hash, 0);
  perform pg_advisory_xact_lock(v_lock_key);

  -- Opportunistic purge of events older than 24 hours (max supported window).
  delete from public.rate_limit_events
  where created_at < v_now - interval '24 hours';

  select count(*), min(created_at)
    into v_count, v_oldest
  from public.rate_limit_events
  where key_hash = p_key_hash
    and created_at >= v_cutoff;

  if v_count < p_limit then
    insert into public.rate_limit_events (key_hash, created_at)
    values (p_key_hash, v_now);
    return query select true, 0;
    return;
  end if;

  v_retry := greatest(
    1,
    ceil(extract(epoch from ((coalesce(v_oldest, v_now) + v_window) - v_now)))::int
  );
  return query select false, v_retry;
end;
$$;

revoke all on function public.consume_rate_limit(text, int, int) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, int, int) to service_role;

-- Record a failure event (no limit check) for progressive lockout accounting.
create or replace function public.record_rate_limit_event(p_key_hash text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_lock_key bigint;
begin
  if p_key_hash is null or length(trim(p_key_hash)) = 0 then
    raise exception 'rate limit key required';
  end if;
  v_lock_key := hashtextextended(p_key_hash, 0);
  perform pg_advisory_xact_lock(v_lock_key);
  insert into public.rate_limit_events (key_hash, created_at) values (p_key_hash, now());
end;
$$;

revoke all on function public.record_rate_limit_event(text) from public, anon, authenticated;
grant execute on function public.record_rate_limit_event(text) to service_role;

-- Count recent events for a key (used for progressive lockout decisions).
create or replace function public.count_rate_limit_events(
  p_key_hash text,
  p_window_seconds int
)
returns table(event_count int, newest_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cutoff timestamptz := now() - make_interval(secs => greatest(1, p_window_seconds));
begin
  return query
  select count(*)::int, max(created_at)
  from public.rate_limit_events
  where key_hash = p_key_hash
    and created_at >= v_cutoff;
end;
$$;

revoke all on function public.count_rate_limit_events(text, int) from public, anon, authenticated;
grant execute on function public.count_rate_limit_events(text, int) to service_role;

-- Purge helper (can be called by service_role, e.g. from /api/health).
create or replace function public.purge_rate_limit_events(p_older_than_seconds int default 86400)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deleted integer;
begin
  if p_older_than_seconds < 60 then
    p_older_than_seconds := 60;
  end if;
  delete from public.rate_limit_events
  where created_at < now() - make_interval(secs => p_older_than_seconds);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end;
$$;

revoke all on function public.purge_rate_limit_events(int) from public, anon, authenticated;
grant execute on function public.purge_rate_limit_events(int) to service_role;

-- Report: no existing rows (new table). For future audits:
-- select count(*) as rate_limit_events from public.rate_limit_events;
