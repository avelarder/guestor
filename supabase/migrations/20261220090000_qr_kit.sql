-- Admin QR kit (issue #18). The printable QR kit embeds the Wi-Fi password in
-- the Wi-Fi QR payload; owners decrypt their own Vault secret through this
-- security definer function. Ownership is enforced in Postgres.

create or replace function public.get_own_property_wifi_password (
  p_property_id uuid
)
returns text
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
      and owner_id = auth.uid()
      and deleted_at is null;

  if v_secret_id is null then
    return null;
  end if;

  return (
    select decrypted_secret
      from vault.decrypted_secrets
      where id = v_secret_id
  );
end;
$$;

revoke all on function public.get_own_property_wifi_password (uuid)
  from public, anon;
grant execute on function public.get_own_property_wifi_password (uuid)
  to authenticated;
