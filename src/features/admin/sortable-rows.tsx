"use client";

import { useCallback, useRef, useState, type DragEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { GripVertical } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Put the items whose ids are listed in that order, in the slots those items already took
 * in `all`; everything else stays where it is. Mirrors the server's reorder, so a filtered
 * admin list (one category's products, one parent's subcategories) can be rearranged.
 */
export function reorderSubset<T extends { id: string }>(all: T[], orderedIds: string[]): T[] {
  const moving = new Set(orderedIds);
  const byId = new Map(all.map((item) => [item.id, item]));
  const queue = orderedIds.map((id) => byId.get(id)).filter(Boolean) as T[];
  return all.map((item) => (moving.has(item.id) ? queue.shift() ?? item : item));
}

/** Move `fromId` to where `toId` is, in a list of ids. */
export function moveId(ids: string[], fromId: string, toId: string): string[] {
  const from = ids.indexOf(fromId);
  const to = ids.indexOf(toId);
  if (from < 0 || to < 0 || from === to) return ids;
  const next = ids.slice();
  next.splice(from, 1);
  next.splice(to, 0, fromId);
  return next;
}

/**
 * Drag-and-drop for table rows. Rows are dragged by their handle (`handleProps`) and dropped
 * on another row (`rowProps`); `canDrop` limits where a row may go (e.g. same parent).
 */
export function useRowDrag<T extends { id: string }>({
  rows,
  onDrop,
  canDrop = () => true,
}: {
  rows: T[];
  onDrop: (fromId: string, toId: string) => void;
  canDrop?: (dragged: T, target: T) => boolean;
}) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [overId, setOverId] = useState<string | null>(null);
  const rowRefs = useRef(new Map<string, HTMLTableRowElement>());

  const find = useCallback((id: string | null) => rows.find((row) => row.id === id), [rows]);
  const indexOf = (id: string | null) => rows.findIndex((row) => row.id === id);

  const end = () => {
    setDragId(null);
    setOverId(null);
  };

  const allowed = (target: T) => {
    const dragged = find(dragId);
    return Boolean(dragged && dragged.id !== target.id && canDrop(dragged, target));
  };

  const handleProps = (row: T) => ({
    draggable: true,
    onDragStart: (event: DragEvent<HTMLElement>) => {
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData("text/plain", row.id);
      const tr = rowRefs.current.get(row.id);
      if (tr) event.dataTransfer.setDragImage(tr, 24, tr.offsetHeight / 2);
      setDragId(row.id);
    },
    onDragEnd: end,
  });

  const rowProps = (row: T) => ({
    ref: (node: HTMLTableRowElement | null) => {
      if (node) rowRefs.current.set(row.id, node);
      else rowRefs.current.delete(row.id);
    },
    onDragOver: (event: DragEvent<HTMLTableRowElement>) => {
      if (!dragId || !allowed(row)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      if (overId !== row.id) setOverId(row.id);
    },
    onDragLeave: (event: DragEvent<HTMLTableRowElement>) => {
      if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
      if (overId === row.id) setOverId(null);
    },
    onDrop: (event: DragEvent<HTMLTableRowElement>) => {
      event.preventDefault();
      const from = dragId;
      end();
      if (from && allowed(row)) onDrop(from, row.id);
    },
    className: cn(
      dragId === row.id && "opacity-40",
      dragId && dragId !== row.id && !allowed(row) && "opacity-60",
      // Line where the row will land: above the target when moving up, below when moving down.
      overId === row.id &&
        (indexOf(dragId) > indexOf(row.id)
          ? "shadow-[inset_0_2px_0_0_var(--accent)]"
          : "shadow-[inset_0_-2px_0_0_var(--accent)]"),
    ),
  });

  return { dragId, handleProps, rowProps };
}

export function DragHandle({
  label,
  ...props
}: { label: string } & ReturnType<ReturnType<typeof useRowDrag>["handleProps"]>) {
  return (
    <span
      {...props}
      role="button"
      tabIndex={-1}
      title={label}
      aria-label={label}
      className="inline-flex h-8 w-6 cursor-grab items-center justify-center rounded-[5px] text-muted-foreground transition hover:bg-muted hover:text-foreground active:cursor-grabbing"
    >
      <GripVertical className="h-4 w-4" />
    </span>
  );
}

type SaveState = "idle" | "saving" | "saved" | "error";

/**
 * Optimistic save of a new order: the caller has already updated its list; on failure
 * `onError` runs (reload from the server). Refreshes the cached catalog lists after.
 */
export function useOrderSaver(save: (ids: string[]) => Promise<unknown>, onError: () => void) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<SaveState>("idle");
  const seq = useRef(0);

  const run = useCallback(
    async (ids: string[]) => {
      const mine = ++seq.current;
      setState("saving");
      try {
        await save(ids);
        if (mine === seq.current) setState("saved");
        await queryClient.invalidateQueries();
      } catch {
        if (mine === seq.current) setState("error");
        onError();
      }
    },
    [save, onError, queryClient],
  );

  return { state, run };
}

export function OrderSaveStatus({
  state,
  hint,
  labels,
}: {
  state: SaveState;
  hint: string;
  labels: { saving: string; saved: string; failed: string };
}) {
  return (
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <GripVertical className="h-3.5 w-3.5" />
        {hint}
      </span>
      <span
        aria-live="polite"
        className={cn(
          state === "saved" && "text-emerald-700 dark:text-emerald-400",
          state === "error" && "text-red-600",
        )}
      >
        {state === "saving" ? labels.saving : state === "saved" ? labels.saved : state === "error" ? labels.failed : ""}
      </span>
    </div>
  );
}
