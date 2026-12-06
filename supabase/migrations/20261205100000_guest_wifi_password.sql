-- Guest Wi-Fi password read (issue #13). The guest pages run as
-- service_role and decrypt the Vault secret through this security definer
-- function; nothing else can call it.

create or replace function public.get_guest_wifi_password (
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

revoke all on function public.get_guest_wifi_password (uuid)
  from public, anon, authenticated;
grant execute on function public.get_guest_wifi_password (uuid)
  to service_role;
