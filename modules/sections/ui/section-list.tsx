"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createElement, useMemo, useRef, useState } from "react";

import { reorderSections } from "../actions";
import { resolveSectionIcon } from "../icons";
import type { Section, SectionKind } from "../schema";

type Order = Record<SectionKind, string[]>;

function SortableRow({
  section,
  propertyId,
  disabled,
  handleLabel,
  editLabel,
}: {
  section: Section;
  propertyId: string;
  disabled: boolean;
  handleLabel: string;
  editLabel: string;
}) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: section.id, disabled });
  const icon = resolveSectionIcon(section.icon, section.kind);

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        opacity: isDragging ? 0.6 : undefined,
      }}
      className="border-border flex items-center gap-2 rounded-lg border p-3"
    >
      <button
        type="button"
        aria-label={handleLabel}
        disabled={disabled}
        {...attributes}
        {...listeners}
        className="text-muted-foreground focus-visible:border-ring focus-visible:ring-ring/50 flex min-h-11 min-w-11 cursor-grab touch-none items-center justify-center rounded-lg outline-none focus-visible:ring-3 disabled:cursor-not-allowed disabled:opacity-40"
      >
        <GripVertical className="size-5" aria-hidden />
      </button>
      {createElement(icon, {
        className: "text-muted-foreground size-5 shrink-0",
        "aria-hidden": true,
      })}
      <span className="min-w-0 flex-1 truncate font-medium">
        {section.name}
      </span>
      <Link
        href={`/admin/properties/${propertyId}/sections/${section.id}`}
        className="inline-flex min-h-11 shrink-0 items-center text-sm font-medium underline underline-offset-4"
      >
        {editLabel}
      </Link>
    </li>
  );
}

export function SectionList({
  propertyId,
  sections,
}: {
  propertyId: string;
  sections: Section[];
}) {
  const t = useTranslations("sections");
  const byId = useMemo(
    () => new Map(sections.map((s) => [s.id, s])),
    [sections],
  );

  const initialOrder: Order = {
    inside: sections.filter((s) => s.kind === "inside").map((s) => s.id),
    outside: sections.filter((s) => s.kind === "outside").map((s) => s.id),
  };
  const [order, setOrder] = useState<Order>(initialOrder);
  const savedOrder = useRef<Order>(initialOrder);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(TouchSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const groupOf = (id: string): SectionKind | null => {
    const section = byId.get(id);
    return section ? section.kind : null;
  };

  const positionInfo = (id: string) => {
    const kind = groupOf(id);
    if (!kind) return null;
    const ids = order[kind];
    const index = ids.indexOf(id);
    if (index < 0) return null;
    return { index, total: ids.length };
  };

  const nameOf = (id: unknown) => byId.get(String(id))?.name ?? String(id);

  const announcements = {
    onDragStart({ active }: DragStartEvent) {
      return t("announcePickup", { name: nameOf(active.id) });
    },
    onDragOver({ active, over }: DragEndEvent) {
      if (!over) return undefined;
      const info = positionInfo(String(over.id));
      if (!info || groupOf(String(over.id)) !== groupOf(String(active.id))) {
        return undefined;
      }
      return t("announceMove", {
        name: nameOf(active.id),
        position: info.index + 1,
        total: info.total,
      });
    },
    onDragEnd({ active, over }: DragEndEvent) {
      if (!over) return undefined;
      const info = positionInfo(String(over.id));
      if (!info) return undefined;
      return t("announceDrop", {
        name: nameOf(active.id),
        position: info.index + 1,
        total: info.total,
      });
    },
    onDragCancel() {
      return t("announceCancel");
    },
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    if (saving || !over) return;
    const kind = groupOf(String(active.id));
    if (!kind || groupOf(String(over.id)) !== kind) return;
    const ids = order[kind];
    const from = ids.indexOf(String(active.id));
    const to = ids.indexOf(String(over.id));
    if (from < 0 || to < 0 || from === to) return;

    const next: Order = {
      ...order,
      [kind]: arrayMove(ids, from, to),
    };
    setOrder(next);
    setSaving(true);
    setError(null);
    const result = await reorderSections(propertyId, [
      ...next.inside,
      ...next.outside,
    ]);
    if (result.status === "error") {
      setOrder(savedOrder.current);
      setError(result.formError ?? "errorReorderFailed");
    } else {
      savedOrder.current = next;
    }
    setSaving(false);
  };

  const renderGroup = (kind: SectionKind) => {
    const ids = order[kind];
    return (
      <section className="mt-6">
        <h2 className="text-lg font-medium">{t(`kind.${kind}`)}</h2>
        {ids.length === 0 ? (
          <p className="text-muted-foreground mt-2 text-sm">
            {t(`empty.${kind}`)}
          </p>
        ) : (
          <SortableContext items={ids} strategy={verticalListSortingStrategy}>
            <ul className="mt-2 space-y-2" aria-label={t(`kind.${kind}`)}>
              {ids.map((id) => {
                const section = byId.get(id);
                if (!section) return null;
                return (
                  <SortableRow
                    key={id}
                    section={section}
                    propertyId={propertyId}
                    disabled={saving}
                    handleLabel={t("dragHandle", { name: section.name })}
                    editLabel={t("edit")}
                  />
                );
              })}
            </ul>
          </SortableContext>
        )}
        <Link
          href={`/admin/properties/${propertyId}/sections/new?kind=${kind}`}
          className="mt-3 inline-flex min-h-11 items-center text-sm font-medium underline underline-offset-4"
        >
          {t(`add.${kind}`)}
        </Link>
      </section>
    );
  };

  return (
    <DndContext
      id={`sections-${propertyId}`}
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={onDragEnd}
      accessibility={{ announcements }}
    >
      {error && (
        <p role="alert" className="text-destructive mt-4 text-sm">
          {t(error)}
        </p>
      )}
      <fieldset disabled={saving} className="contents">
        {renderGroup("inside")}
        {renderGroup("outside")}
      </fieldset>
    </DndContext>
  );
}
