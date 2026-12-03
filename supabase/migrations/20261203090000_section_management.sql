-- Section management: column-level grants, reorder and soft-delete RPCs
-- (issue #9). position and kind/name/icon are writable directly;
-- deleted_at and property_id only change through the RPCs or not at all.

-- ---------------------------------------------------------------------------
-- Check constraints and the ordering index (per kind, live rows only).
-- ---------------------------------------------------------------------------

alter table public.sections
  add constraint sections_name_check
    check (char_length(btrim(name)) between 1 and 60);

alter table public.sections
  add constraint sections_position_check
    check (position >= 0);

create index sections_property_kind_position_idx
  on public.sections (property_id, kind, position)
  where deleted_at is null;

-- ---------------------------------------------------------------------------
-- reorder_sections: atomic reorder of every non-deleted section of a
-- property. The caller must pass exactly the property's live section ids;
-- each section's position becomes its array index (0-based).
-- ---------------------------------------------------------------------------

create or replace function public.reorder_sections (
  p_property_id uuid,
  p_section_ids uuid[]
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.properties
    where id = p_property_id
      and deleted_at is null
      and owner_id = auth.uid ()
  ) then
    raise insufficient_privilege using message = 'property not found';
  end if;

  if p_section_ids is null
    or exists (
      select 1
        from unnest(p_section_ids) as u (id)
        group by u.id
        having count(*) > 1
    )
    or (select count(*) from unnest(p_section_ids)) <> (
      select count(*) from public.sections
        where property_id = p_property_id and deleted_at is null
    )
    or exists (
      select 1
        from unnest(p_section_ids) as u (id)
        where not exists (
          select 1 from public.sections s
            where s.id = u.id
              and s.property_id = p_property_id
              and s.deleted_at is null
        )
    )
  then
    raise invalid_parameter_value
      using message = 'section ids must match the property''s sections exactly';
  end if;

  update public.sections s
    set position = u.ord - 1
    from unnest(p_section_ids) with ordinality as u (id, ord)
    where s.id = u.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- soft_delete_section: stamps deleted_at once the section has no live
-- knowledge items or media assets.
-- ---------------------------------------------------------------------------

create or replace function public.soft_delete_section (p_section_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
      from public.sections s
      join public.properties p on p.id = s.property_id
    where s.id = p_section_id
      and s.deleted_at is null
      and p.deleted_at is null
      and p.owner_id = auth.uid ()
  ) then
    raise insufficient_privilege using message = 'section not found';
  end if;

  if exists (
    select 1 from public.knowledge_items
    where section_id = p_section_id and deleted_at is null
  ) or exists (
    select 1 from public.media_assets
    where section_id = p_section_id and deleted_at is null
  ) then
    raise foreign_key_violation
      using message = 'section still has knowledge items or media assets';
  end if;

  update public.sections
    set deleted_at = now()
    where id = p_section_id;
end;
$$;

revoke all on function public.reorder_sections (uuid, uuid[])
  from public, anon;
revoke all on function public.soft_delete_section (uuid)
  from public, anon;
grant execute on function public.reorder_sections (uuid, uuid[])
  to authenticated;
grant execute on function public.soft_delete_section (uuid)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Column-level privileges: deleted_at and property_id are no longer
-- writable directly; soft_delete_section owns deleted_at and property_id
-- never changes.
-- ---------------------------------------------------------------------------

revoke insert, update on public.sections from authenticated;

grant insert (
  property_id,
  name,
  icon,
  kind,
  position
) on public.sections to authenticated;

grant update (
  name,
  icon,
  kind,
  position
) on public.sections to authenticated;
