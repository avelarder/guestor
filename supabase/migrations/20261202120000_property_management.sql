-- Property management: Vault-backed Wi-Fi password RPCs and soft delete
-- (issue #8). Owners can only reach vault.secrets through these
-- security definer functions; wifi_secret_id, deleted_at and owner_id can
-- only change through the RPCs, never via direct column writes.

-- ---------------------------------------------------------------------------
-- set_property_wifi_password: create/update/clear the Vault secret.
-- p_password null clears the secret and nulls wifi_secret_id.
-- ---------------------------------------------------------------------------

create or replace function public.set_property_wifi_password (
  p_property_id uuid,
  p_password text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
begin
  select wifi_secret_id into v_secret_id
    from public.properties
    where id = p_property_id
      and deleted_at is null
      and owner_id = auth.uid ();

  if not found then
    raise insufficient_privilege using message = 'property not found';
  end if;

  if p_password is null then
    if v_secret_id is not null then
      delete from vault.secrets where id = v_secret_id;
    end if;
    update public.properties
      set wifi_secret_id = null
      where id = p_property_id;
    return;
  end if;

  if length(p_password) < 8 or length(p_password) > 63 then
    raise invalid_parameter_value
      using message = 'wifi password must be 8-63 characters';
  end if;

  if v_secret_id is not null then
    perform vault.update_secret (v_secret_id, p_password);
  else
    v_secret_id := vault.create_secret (
      p_password,
      'property_wifi_' || p_property_id::text
    );
    update public.properties
      set wifi_secret_id = v_secret_id
      where id = p_property_id;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- soft_delete_property: removes the Vault secret and stamps deleted_at.
-- ---------------------------------------------------------------------------

create or replace function public.soft_delete_property (p_property_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret_id uuid;
begin
  select wifi_secret_id into v_secret_id
    from public.properties
    where id = p_property_id
      and deleted_at is null
      and owner_id = auth.uid ();

  if not found then
    raise insufficient_privilege using message = 'property not found';
  end if;

  if v_secret_id is not null then
    delete from vault.secrets where id = v_secret_id;
  end if;

  update public.properties
    set wifi_secret_id = null, deleted_at = now()
    where id = p_property_id;
end;
$$;

revoke all on function public.set_property_wifi_password (uuid, text)
  from public, anon;
revoke all on function public.soft_delete_property (uuid)
  from public, anon;
grant execute on function public.set_property_wifi_password (uuid, text)
  to authenticated;
grant execute on function public.soft_delete_property (uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Column-level privileges: wifi_secret_id, deleted_at, owner_id and
-- cover_media_id are no longer writable directly; the RPCs own them.
-- ---------------------------------------------------------------------------

revoke insert, update on public.properties from authenticated;

grant insert (
  owner_id,
  slug,
  name,
  address,
  lat,
  lng,
  city,
  timezone,
  default_locale,
  wifi_ssid,
  checkin_time,
  checkout_time
) on public.properties to authenticated;

grant update (
  slug,
  name,
  address,
  lat,
  lng,
  city,
  timezone,
  default_locale,
  wifi_ssid,
  checkin_time,
  checkout_time
) on public.properties to authenticated;
