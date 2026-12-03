-- Typed knowledge items and starter templates (issue #10).
-- Column-level grants keep type, property_id and deleted_at out of direct
-- writes; soft delete and template application go through owner-checked
-- security definer RPCs.

-- ---------------------------------------------------------------------------
-- Check constraints and the grouping index.
-- ---------------------------------------------------------------------------

alter table public.knowledge_items
  add constraint knowledge_items_title_check
    check (char_length(btrim(title)) between 1 and 120);

alter table public.knowledge_items
  add constraint knowledge_items_body_check
    check (char_length(body_md) <= 5000);

alter table public.knowledge_items
  add constraint knowledge_items_data_check
    check (jsonb_typeof(data) = 'object');

alter table public.knowledge_items
  add constraint knowledge_items_schedule_check
    check ((type = 'schedule') = (schedule is not null));

create index knowledge_items_property_section_idx
  on public.knowledge_items (property_id, section_id)
  where deleted_at is null;

-- ---------------------------------------------------------------------------
-- soft_delete_knowledge_item: stamps deleted_at for the owner only.
-- ---------------------------------------------------------------------------

create or replace function public.soft_delete_knowledge_item (
  p_item_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
      from public.knowledge_items i
      join public.properties p on p.id = i.property_id
    where i.id = p_item_id
      and i.deleted_at is null
      and p.deleted_at is null
      and p.owner_id = auth.uid ()
  ) then
    raise insufficient_privilege using message = 'knowledge item not found';
  end if;

  update public.knowledge_items
    set deleted_at = now()
    where id = p_item_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- apply_knowledge_template: atomically creates the pack's sections and items
-- on an empty knowledge base. Sections are reused by kind +
-- lower(btrim(name)), otherwise appended at the end of their kind group.
-- ---------------------------------------------------------------------------

create or replace function public.apply_knowledge_template (
  p_property_id uuid,
  p_sections jsonb,
  p_items jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_section record;
  v_item record;
  v_section_id uuid;
  v_schedule jsonb;
  v_data jsonb;
begin
  if not exists (
    select 1 from public.properties
    where id = p_property_id
      and deleted_at is null
      and owner_id = auth.uid ()
  ) then
    raise insufficient_privilege using message = 'property not found';
  end if;

  if exists (
    select 1 from public.knowledge_items
    where property_id = p_property_id and deleted_at is null
  ) then
    raise unique_violation
      using message = 'template can only be applied to an empty knowledge base';
  end if;

  drop table if exists pg_temp.knowledge_template_sections;
  create temporary table knowledge_template_sections (
    key text primary key,
    section_id uuid
  ) on commit drop;

  for v_section in
    select value from jsonb_array_elements(p_sections)
  loop
    select s.id into v_section_id
      from public.sections s
      where s.property_id = p_property_id
        and s.deleted_at is null
        and s.kind = (v_section.value ->> 'kind')::public.section_kind
        and lower(btrim(s.name)) = lower(btrim(v_section.value ->> 'name'));

    if not found then
      if (select count(*) from public.sections
            where property_id = p_property_id
              and deleted_at is null) >= 50 then
        raise program_limit_exceeded
          using message = 'section limit reached';
      end if;

      insert into public.sections (property_id, name, kind, icon, position)
      values (
        p_property_id,
        v_section.value ->> 'name',
        (v_section.value ->> 'kind')::public.section_kind,
        v_section.value ->> 'icon',
        (select coalesce(max(position) + 1, 0) from public.sections
          where property_id = p_property_id
            and deleted_at is null
            and kind = (v_section.value ->> 'kind')::public.section_kind)
      )
      returning id into v_section_id;
    end if;

    insert into knowledge_template_sections (key, section_id)
    values (v_section.value ->> 'key', v_section_id);
  end loop;

  for v_item in
    select value from jsonb_array_elements(p_items)
  loop
    v_section_id := null;
    if v_item.value ->> 'section_key' is not null
      and v_item.value ->> 'section_key' <> '' then
      select section_id into v_section_id
        from knowledge_template_sections
        where key = v_item.value ->> 'section_key';
      if not found then
        raise invalid_parameter_value
          using message = 'unknown section key';
      end if;
    end if;

    v_data := coalesce(v_item.value -> 'data', '{}'::jsonb);
    if v_data = 'null'::jsonb then
      v_data := '{}'::jsonb;
    end if;

    v_schedule := v_item.value -> 'schedule';
    if v_schedule = 'null'::jsonb then
      v_schedule := null;
    end if;

    insert into public.knowledge_items
      (property_id, section_id, type, title, body_md, data, schedule,
       visibility)
    values (
      p_property_id,
      v_section_id,
      (v_item.value ->> 'type')::public.knowledge_type,
      v_item.value ->> 'title',
      coalesce(v_item.value ->> 'body_md', ''),
      v_data,
      v_schedule,
      coalesce(
        (v_item.value ->> 'visibility')::public.visibility, 'public')
    );
  end loop;
end;
$$;

revoke all on function public.soft_delete_knowledge_item (uuid)
  from public, anon;
revoke all on function public.apply_knowledge_template (uuid, jsonb, jsonb)
  from public, anon;
grant execute on function public.soft_delete_knowledge_item (uuid)
  to authenticated;
grant execute on function public.apply_knowledge_template (uuid, jsonb, jsonb)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Column-level privileges: type, property_id and deleted_at are not
-- writable directly; soft_delete_knowledge_item owns deleted_at and the
-- template RPC owns type/property_id for its rows.
-- ---------------------------------------------------------------------------

revoke insert, update on public.knowledge_items from authenticated;

grant insert (
  property_id,
  section_id,
  type,
  title,
  body_md,
  data,
  schedule,
  visibility
) on public.knowledge_items to authenticated;

grant update (
  section_id,
  title,
  body_md,
  data,
  schedule,
  visibility
) on public.knowledge_items to authenticated;
