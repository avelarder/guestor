-- Stay management: check constraints, column grants and the
-- create/regenerate/revoke RPCs (issue #11). All stay writes go through
-- the security definer RPCs; authenticated keeps select only.

-- ---------------------------------------------------------------------------
-- Check constraints. The code_hash shape (64 hex chars) guarantees a plain
-- 6-digit code can never be stored. guest_name/guest_phone mirror the form
-- validation.
-- ---------------------------------------------------------------------------

alter table public.stays
  add constraint stays_code_hash_check
    check (code_hash ~ '^[0-9a-f]{64}$');

alter table public.stays
  add constraint stays_guest_name_check
    check (guest_name is null or char_length(btrim(guest_name)) between 1 and 100);

alter table public.stays
  add constraint stays_guest_phone_check
    check (guest_phone is null or guest_phone ~ '^\+[1-9][0-9]{7,14}$');

-- ---------------------------------------------------------------------------
-- create_stay: inserts a manual stay for a property the caller owns.
-- The dates become timestamps at the property's checkin/checkout times
-- (defaults 15:00 / 11:00) in the property's timezone.
-- ---------------------------------------------------------------------------

create or replace function public.create_stay (
  p_property_id uuid,
  p_check_in date,
  p_check_out date,
  p_guest_name text,
  p_guest_phone text,
  p_code_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_property public.properties%rowtype;
  v_check_in timestamptz;
  v_check_out timestamptz;
  v_stay_id uuid;
begin
  select * into v_property
    from public.properties
    where id = p_property_id
      and deleted_at is null
      and owner_id = auth.uid ();

  if not found then
    raise insufficient_privilege using message = 'property not found';
  end if;

  if p_check_out <= p_check_in or p_check_out - p_check_in > 365 then
    raise invalid_parameter_value
      using message = 'check-out must be 1-365 nights after check-in';
  end if;

  v_check_in := (p_check_in + coalesce(v_property.checkin_time, time '15:00'))::timestamp
    at time zone v_property.timezone;
  v_check_out := (p_check_out + coalesce(v_property.checkout_time, time '11:00'))::timestamp
    at time zone v_property.timezone;

  if v_check_out <= now() then
    raise invalid_parameter_value
      using message = 'check-out must be in the future';
  end if;

  insert into public.stays (
    property_id, code_hash, check_in, check_out,
    guest_name, guest_phone, source, status
  )
  values (
    p_property_id, p_code_hash, v_check_in, v_check_out,
    p_guest_name, p_guest_phone, 'manual', 'active'
  )
  returning id into v_stay_id;

  return v_stay_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- regenerate_stay_code: replaces the code hash of an active stay and
-- revokes all its open guest sessions, in one transaction.
-- ---------------------------------------------------------------------------

create or replace function public.regenerate_stay_code (
  p_stay_id uuid,
  p_code_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stay public.stays%rowtype;
begin
  select s.* into v_stay
    from public.stays s
    join public.properties p on p.id = s.property_id
    where s.id = p_stay_id
      and s.deleted_at is null
      and p.deleted_at is null
      and p.owner_id = auth.uid ();

  if not found then
    raise insufficient_privilege using message = 'stay not found';
  end if;

  if v_stay.status <> 'active'
    or now () >= v_stay.check_out + interval '12 hours' then
    raise invalid_parameter_value using message = 'stay is not active';
  end if;

  update public.stays
    set code_hash = p_code_hash
    where id = p_stay_id;

  update public.guest_sessions
    set revoked_at = now ()
    where stay_id = p_stay_id
      and revoked_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- revoke_stay: cancels an active stay and revokes its open guest sessions.
-- Revoking an already cancelled/expired stay is a no-op.
-- ---------------------------------------------------------------------------

create or replace function public.revoke_stay (p_stay_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stay public.stays%rowtype;
begin
  select s.* into v_stay
    from public.stays s
    join public.properties p on p.id = s.property_id
    where s.id = p_stay_id
      and s.deleted_at is null
      and p.deleted_at is null
      and p.owner_id = auth.uid ();

  if not found then
    raise insufficient_privilege using message = 'stay not found';
  end if;

  if v_stay.status = 'active' then
    update public.stays
      set status = 'cancelled'
      where id = p_stay_id;

    update public.guest_sessions
      set revoked_at = now ()
      where stay_id = p_stay_id
        and revoked_at is null;
  end if;
end;
$$;

revoke all on function public.create_stay (uuid, date, date, text, text, text)
  from public, anon;
revoke all on function public.regenerate_stay_code (uuid, text)
  from public, anon;
revoke all on function public.revoke_stay (uuid)
  from public, anon;

grant execute on function public.create_stay (uuid, date, date, text, text, text)
  to authenticated;
grant execute on function public.regenerate_stay_code (uuid, text)
  to authenticated;
grant execute on function public.revoke_stay (uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Column-level privileges: stays are read-only for authenticated; every
-- write goes through the RPCs above. The service role (#30) is unaffected.
-- ---------------------------------------------------------------------------

revoke insert, update on public.stays from authenticated;
