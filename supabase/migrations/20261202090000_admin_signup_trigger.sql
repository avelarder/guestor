-- Admin signup trigger (issue #7): every new auth.users row gets exactly one
-- public.admins row, prefilled from provider metadata when present.

create or replace function public.handle_new_auth_user ()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admins (id, name)
  values (
    new.id,
    nullif(
      coalesce(
        new.raw_user_meta_data ->> 'full_name',
        new.raw_user_meta_data ->> 'name'
      ),
      ''
    )
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row
execute function public.handle_new_auth_user ();

revoke execute on function public.handle_new_auth_user () from public, anon, authenticated;
