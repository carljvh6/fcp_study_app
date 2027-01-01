"use client";

import { createContext, useContext, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import type { WardLayout } from "@/lib/appearance";

/**
 * Moving patients' cards up and down in a ward, and to other columns: by the ⠿ (a finger scrolls the page
 * anywhere else), or with a mouse by the whole card. Pointer events, because the browser's own drag and
 * drop doesn't work with a finger on every phone. Columns have data-column, cards data-card.
 */
type Over = {
  /** The column's key. */
  column: string;
  /** In a ward: the card it goes before, or null for the end. */
  before: string | null;
  /** The line that shows where it goes. */
  mark: { id: string; edge: "top" | "bottom" } | null;
};
type Drag = { id: string; startX: number; startY: number; x: number; y: number; moved: boolean; over: Over | null };

const DragContext = createContext<{ dragged: string | null; over: Over | null; start: (e: ReactPointerEvent, id: string) => void } | null>(null);

/** How far to move before it's a drag, not a click. */
const THRESHOLD = 6;
/** This near the edge of the window, or of the board from left to right, it scrolls along. */
const EDGE = 60;
const SCROLL_STEP = 10;

/** The place under the pointer, or null, also where the card already is. */
function placeAt(x: number, y: number, id: string): Over | null {
  const column = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column]");
  if (!column) return null;
  const key = column.dataset.column!;
  const cards = [...column.querySelectorAll<HTMLElement>("[data-card]")];
  const at = cards.findIndex((c) => c.dataset.card === id);
  // The other columns have an order of their own.
  if (column.dataset.arrange === undefined) return at < 0 ? { column: key, before: null, mark: null } : null;
  const others = cards.filter((_, i) => i !== at);
  const index = others.findIndex((c) => {
    const { top, bottom } = c.getBoundingClientRect();
    return y < (top + bottom) / 2;
  });
  if (at >= 0 && at === (index < 0 ? others.length : index)) return null;
  const next = others[index]?.dataset.card;
  const last = others.at(-1)?.dataset.card;
  return { column: key, before: next ?? null, mark: next ? { id: next, edge: "top" } : last ? { id: last, edge: "bottom" } : null };
}

/** Around the columns: across on a phone, the next one shows at the edge, and they scroll up to both edges of the screen. */
const BOARD: Record<WardLayout, string> = {
  auto: "flex-col sm:flex-row sm:items-start sm:overflow-x-auto sm:pb-3",
  across: "-mx-4 flex-row items-start overflow-x-auto px-4 pb-3 sm:mx-0 sm:px-0",
  down: "flex-col",
};
/** For each column. */
export const COLUMN: Record<WardLayout, string> = {
  auto: "sm:w-88 sm:shrink-0",
  across: "w-[85vw] max-w-88 shrink-0",
  down: "w-full max-w-3xl",
};

/** Around the columns, which it scrolls from left to right when they're side by side. */
export function DragCards({ layout, nameOf, onDrop, children }: { layout: WardLayout; nameOf: (id: string) => string; onDrop: (id: string, column: string, before: string | null) => void; children: ReactNode }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  const board = useRef<HTMLDivElement>(null);

  const activeId = drag?.id;
  useEffect(() => {
    if (!activeId) return;
    const onMove = (e: PointerEvent) =>
      setDrag((d) => {
        if (!d) return d;
        const moved = d.moved || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > THRESHOLD;
        return { ...d, x: e.clientX, y: e.clientY, moved, over: moved ? placeAt(e.clientX, e.clientY, d.id) : null };
      });
    const scroll = setInterval(
      () =>
        setDrag((d) => {
          const edges = board.current?.getBoundingClientRect();
          if (!d?.moved || !edges) return d;
          const step = (at: number, from: number, to: number) => (at < from + EDGE ? -SCROLL_STEP : at > to - EDGE ? SCROLL_STEP : 0);
          const down = step(d.y, 0, window.innerHeight);
          const right = step(d.x, Math.max(0, edges.left), Math.min(window.innerWidth, edges.right));
          if (!down && !right) return d;
          window.scrollBy(0, down);
          board.current?.scrollBy(right, 0);
          return { ...d, over: placeAt(d.x, d.y, d.id) };
        }),
      16,
    );
    const cancel = () => setDrag(null);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && cancel();
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(scroll);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [activeId]);

  // Apart from the rest: it needs where the drag is now.
  useEffect(() => {
    if (!drag) return;
    const drop = () => {
      setDrag(null);
      if (!drag.moved) return;
      // Let go over its own card: that isn't a click on what's there.
      const noClick = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", noClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", noClick, { capture: true }));
      if (drag.over) onDrop(drag.id, drag.over.column, drag.over.before);
    };
    window.addEventListener("pointerup", drop);
    return () => window.removeEventListener("pointerup", drop);
  });

  const start = (e: ReactPointerEvent, id: string) => {
    if (e.button !== 0 || !e.isPrimary) return;
    setDrag({ id, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, over: null });
  };

  const moving = drag?.moved ? drag : null;
  return (
    <DragContext value={{ dragged: moving?.id ?? null, over: moving?.over ?? null, start }}>
      <div ref={board} className={`flex gap-4 ${BOARD[layout]} ${drag ? "select-none" : ""}`}>
        {children}
      </div>
      {moving && (
        <div
          aria-hidden
          style={{ left: Math.max(8, Math.min(moving.x + 12, window.innerWidth - 232)), top: moving.y - 44 }}
          className="pointer-events-none fixed z-50 w-max max-w-56 truncate rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white shadow-lg"
        >
          {nameOf(moving.id)}
        </div>
      )}
    </DragContext>
  );
}

/** For a card with this patient: what starts a drag, and how it looks while something is dragged. */
export function useCardDrag(id: string) {
  const drag = useContext(DragContext);
  const edge = drag?.over?.mark?.id === id && drag.over.mark.edge;
  const mark = edge ? `relative before:absolute before:inset-x-0 before:h-0.5 before:bg-teal-500 ${edge === "top" ? "before:-top-1.5" : "before:-bottom-1.5"}` : "";
  return {
    className: `${drag?.dragged === id ? "opacity-40" : ""} ${mark}`,
    onHandle: (e: ReactPointerEvent) => drag?.start(e, id),
    onCard: (e: ReactPointerEvent) => {
      const at = e.target as Element;
      // Not in a popup, which React counts as inside the card, nor where you type or choose.
      if (e.pointerType === "mouse" && e.currentTarget.contains(at) && !at.closest("input, textarea, select, form")) drag?.start(e, id);
    },
  };
}

/** Whether a card is held over this column. */
export const useIsOver = (column: string) => useContext(DragContext)?.over?.column === column;

export function DragHandle({ patientId }: { patientId: string }) {
  const { onHandle } = useCardDrag(patientId);
  return (
    <span
      onPointerDown={(e) => {
        // The card would start it too.
        e.stopPropagation();
        onHandle(e);
      }}
      title="Drag to another place or ward"
      className="-my-0.5 -ml-2 flex h-7 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-base text-zinc-400 select-none hover:text-teal-700 dark:text-zinc-500 dark:hover:text-teal-300"
    >
      ⠿
    </span>
  );
}
