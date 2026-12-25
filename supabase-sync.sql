-- Run once in Supabase: SQL Editor → New query → paste → Run.
-- Stores only locked (encrypted) text. Nobody can read the table directly. The planner talks to it through these functions.

create table if not exists public.sync_blobs (
  id         text   not null check (id ~ '^[0-9a-f]{32}$'),
  part       text   not null check (part in ('core', 'photos')),
  token_hash text   not null,
  data       text   not null,
  version    bigint not null default 1,
  updated_at timestamptz not null default now(),
  primary key (id, part)
);
alter table public.sync_blobs enable row level security;       -- no policies on purpose: the table is closed
revoke all on public.sync_blobs from anon, authenticated;

create or replace function public.sync_meta(p_id text)
returns table (part text, version bigint, updated_at timestamptz)
language sql security definer set search_path = public as $$
  select part, version, updated_at from public.sync_blobs where id = p_id
$$;

create or replace function public.sync_get(p_id text, p_part text)
returns table (data text, version bigint, updated_at timestamptz)
language sql security definer set search_path = public as $$
  select data, version, updated_at from public.sync_blobs where id = p_id and part = p_part
$$;

-- p_expected: 0 = must not exist yet, a number = must be at that version, null = overwrite.
create or replace function public.sync_put(p_id text, p_part text, p_token text, p_data text, p_expected bigint)
returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint; th text; h text;
begin
  if p_id !~ '^[0-9a-f]{32}$' then raise exception 'bad id'; end if;
  if p_part not in ('core', 'photos') then raise exception 'bad part'; end if;
  if p_token is null or length(p_token) < 16 then raise exception 'bad token'; end if;
  if p_data is null or length(p_data) > 12000000 then raise exception 'too large'; end if;
  h := encode(sha256(convert_to(p_token, 'utf8')), 'hex');
  select version, token_hash into v, th from public.sync_blobs where id = p_id and part = p_part for update;
  if not found then
    if p_expected is not null and p_expected <> 0 then raise exception 'conflict'; end if;
    insert into public.sync_blobs (id, part, token_hash, data) values (p_id, p_part, h, p_data);
    return 1;
  end if;
  if th <> h then raise exception 'forbidden'; end if;
  if p_expected is not null and p_expected <> v then raise exception 'conflict'; end if;
  update public.sync_blobs set data = p_data, version = v + 1, updated_at = now() where id = p_id and part = p_part;
  return v + 1;
end $$;

create or replace function public.sync_delete(p_id text, p_token text)
returns integer
language plpgsql security definer set search_path = public as $$
declare n integer; h text;
begin
  if p_id !~ '^[0-9a-f]{32}$' or p_token is null or length(p_token) < 16 then raise exception 'bad request'; end if;
  h := encode(sha256(convert_to(p_token, 'utf8')), 'hex');
  delete from public.sync_blobs where id = p_id and token_hash = h;
  get diagnostics n = row_count;
  return n;
end $$;

revoke all on function public.sync_meta(text), public.sync_get(text, text), public.sync_put(text, text, text, text, bigint), public.sync_delete(text, text) from public;
grant execute on function public.sync_meta(text), public.sync_get(text, text), public.sync_put(text, text, text, text, bigint), public.sync_delete(text, text) to anon, authenticated;
