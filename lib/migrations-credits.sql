-- Local proposal only. Do not apply to production until both clients are ready.
begin;
create table if not exists public.credit_devices (
  client_id uuid primary key,
  credits integer not null default 5 check (credits >= 0),
  -- 新设备自动获得 7 天不限次试用；试用期不消耗任何余额，到期后回落到次数逻辑。
  trial_ends_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.credit_devices
  add column if not exists trial_ends_at timestamptz not null default (now() + interval '7 days');

create table if not exists public.credit_codes (
  code_hash text primary key check (code_hash ~ '^[0-9a-f]{64}$'),
  reward_type text not null check (reward_type in ('credits', 'days')),
  reward_value integer not null check (reward_value between 1 and 3650),
  remaining_credits integer not null default 0 check (remaining_credits >= 0),
  batch_note text not null default '',
  activated_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  check ((reward_type = 'credits' and remaining_credits <= reward_value)
      or (reward_type = 'days' and remaining_credits = 0))
);

create table if not exists public.credit_operations (
  id uuid primary key,
  client_id uuid not null references public.credit_devices(client_id),
  facts_hash text not null check (facts_hash ~ '^[0-9a-f]{64}$'),
  code_hash text references public.credit_codes(code_hash),
  source text not null check (source in ('free', 'card', 'days', 'trial')),
  status text not null check (status in ('reserved', 'completed', 'released')),
  reserved_at timestamptz not null default now(),
  finished_at timestamptz
);
create index if not exists credit_operations_stale_idx
  on public.credit_operations(client_id, reserved_at) where status = 'reserved';

-- 已存在的库需要重建约束，才能接受 'trial' 来源
alter table public.credit_operations drop constraint if exists credit_operations_source_check;
alter table public.credit_operations add constraint credit_operations_source_check
  check (source in ('free', 'card', 'days', 'trial'));

alter table public.credit_devices enable row level security;
alter table public.credit_codes enable row level security;
alter table public.credit_operations enable row level security;
revoke all on public.credit_devices, public.credit_codes, public.credit_operations from public, anon, authenticated;
grant select, insert, update on public.credit_devices, public.credit_codes, public.credit_operations to service_role;
grant delete on public.credit_operations to service_role;

-- A card remains a bearer credential after first activation. Re-entering it never awards value again.
create or replace function public.activate_credit_code(p_hash text)
returns table (valid boolean, kind text, remaining integer, expires_at timestamptz)
language plpgsql set search_path = '' as $$
declare v_card public.credit_codes%rowtype;
begin
  select * into v_card from public.credit_codes where code_hash = p_hash for update;
  if not found then
    return query select false, ''::text, 0, null::timestamptz;
    return;
  end if;
  if v_card.activated_at is null then
    update public.credit_codes
       set activated_at = now(),
           expires_at = case when reward_type = 'days'
             then now() + make_interval(days => reward_value) else null end
     where code_hash = p_hash returning * into v_card;
  end if;
  return query select true, v_card.reward_type, v_card.remaining_credits, v_card.expires_at;
end;
$$;

create or replace function public.reserve_generation_credit(
  p_operation_id uuid, p_client_id uuid, p_code_hash text, p_facts_hash text
)
returns table (allowed boolean, reason text, payment_source text)
language plpgsql set search_path = '' as $$
declare
  v_op public.credit_operations%rowtype;
  v_card public.credit_codes%rowtype;
  v_device public.credit_devices%rowtype;
  v_source text;
begin
  if p_facts_hash !~ '^[0-9a-f]{64}$' then
    return query select false, 'INVALID_FACTS_HASH'::text, ''::text;
    return;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_operation_id::text, 0));
  insert into public.credit_devices (client_id) values (p_client_id) on conflict do nothing;

  -- A crashed stream cannot strand a reservation forever. Reclaim on the next request.
  for v_op in select * from public.credit_operations
    where client_id = p_client_id and status = 'reserved'
      and reserved_at < now() - interval '10 minutes' for update
  loop
    if v_op.source = 'free' then
      update public.credit_devices set credits = credits + 1, updated_at = now()
        where client_id = p_client_id;
    elsif v_op.source = 'card' then
      update public.credit_codes set remaining_credits = remaining_credits + 1
        where code_hash = v_op.code_hash;
    end if;
    update public.credit_operations set status = 'released', finished_at = now() where id = v_op.id;
  end loop;

  select * into v_op from public.credit_operations where id = p_operation_id for update;
  if found then
    if v_op.client_id <> p_client_id then
      return query select false, 'OPERATION_OWNER_MISMATCH'::text, ''::text;
      return;
    end if;
    if v_op.facts_hash <> p_facts_hash then
      return query select false, 'FACTS_CHANGED'::text, ''::text;
      return;
    end if;
    if v_op.status = 'completed' then
      return query select true, 'ALREADY_PAID'::text, v_op.source;
      return;
    end if;
    if v_op.status = 'reserved' then
      return query select false, 'IN_PROGRESS'::text, v_op.source;
      return;
    end if;
    delete from public.credit_operations where id = p_operation_id;
  end if;

  -- 1) 新设备 7 天试用：不消耗任何余额，先判它。
  if v_source is null then
    select * into v_device from public.credit_devices where client_id = p_client_id for update;
    if v_device.trial_ends_at is not null and v_device.trial_ends_at > now() then
      v_source := 'trial';
    end if;
  end if;

  -- 2) 有效期内的天数卡：不消耗任何余额，先判它，免费额度才能留到窗口结束后用。
  if p_code_hash is not null then
    select * into v_card from public.credit_codes where code_hash = p_code_hash for update;
    if not found or v_card.activated_at is null then
      return query select false, 'INVALID_CODE'::text, ''::text;
      return;
    end if;
    if v_card.reward_type = 'days' and v_card.expires_at > now() then
      v_source := 'days';
    end if;
  end if;

  -- 2) 免费额度优先于次数卡：先把赠送的 5 次用完，再动付费余额。
  if v_source is null then
    select * into v_device from public.credit_devices where client_id = p_client_id for update;
    if v_device.credits > 0 then
      update public.credit_devices set credits = credits - 1, updated_at = now()
        where client_id = p_client_id;
      v_source := 'free';
    end if;
  end if;

  -- 3) 次数卡余额：免费额度为 0 时才扣。
  if v_source is null and p_code_hash is not null
     and v_card.reward_type = 'credits' and v_card.remaining_credits > 0 then
    update public.credit_codes set remaining_credits = remaining_credits - 1
      where code_hash = p_code_hash;
    v_source := 'card';
  end if;

  if v_source is null then
    return query select false, 'INSUFFICIENT_CREDITS'::text, ''::text;
    return;
  end if;

  insert into public.credit_operations (id, client_id, facts_hash, code_hash, source, status)
    values (p_operation_id, p_client_id, p_facts_hash,
      case when v_source in ('card', 'days') then p_code_hash else null end,
      v_source, 'reserved');
  return query select true, 'RESERVED'::text, v_source;
end;
$$;

create or replace function public.finish_generation_credit(
  p_operation_id uuid, p_client_id uuid, p_success boolean
)
returns boolean language plpgsql set search_path = '' as $$
declare v_op public.credit_operations%rowtype;
begin
  select * into v_op from public.credit_operations where id = p_operation_id for update;
  if not found or v_op.client_id <> p_client_id or v_op.status <> 'reserved' then
    return false;
  end if;
  if p_success then
    update public.credit_operations set status = 'completed', finished_at = now()
      where id = p_operation_id;
  else
    if v_op.source = 'free' then
      update public.credit_devices set credits = credits + 1, updated_at = now()
        where client_id = p_client_id;
    elsif v_op.source = 'card' then
      update public.credit_codes set remaining_credits = remaining_credits + 1
        where code_hash = v_op.code_hash;
    end if;
    update public.credit_operations set status = 'released', finished_at = now()
      where id = p_operation_id;
  end if;
  return true;
end;
$$;

revoke all on function public.activate_credit_code(text) from public, anon, authenticated;
revoke all on function public.reserve_generation_credit(uuid, uuid, text, text) from public, anon, authenticated;
revoke all on function public.finish_generation_credit(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.activate_credit_code(text) to service_role;
grant execute on function public.reserve_generation_credit(uuid, uuid, text, text) to service_role;
grant execute on function public.finish_generation_credit(uuid, uuid, boolean) to service_role;
commit;
