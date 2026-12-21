"use client";

import { createContext, useContext, useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { flatten, type LifeItem } from "@/lib/life/items";
import { listsFor, moveToList, pathTo } from "@/lib/life/client";
import { ErrorText, useRun } from "./SharedWith";

/**
 * Moving what's in a list to another list by dragging it: by its ⠿ (a finger scrolls the page
 * anywhere else), or with a mouse also by its text. Pointer events, because the browser's own drag
 * and drop doesn't work with a finger on every phone. An <li> with data-item can be dropped on.
 */
type Drag = { id: string; startX: number; startY: number; x: number; y: number; moved: boolean; over: string | null };

type DragState = { dragged: string | null; over: string | null; start: (e: ReactPointerEvent, item: LifeItem) => void };
/** Null on an item's card: there are no other lists to drop on there. */
const DragContext = createContext<DragState | null>(null);

/** How far to move before it's a drag, not a click. */
const THRESHOLD = 6;
/** This near the top or bottom of the window, the page scrolls along. */
const EDGE = 70;
const SCROLL_STEP = 10;

/** The list under the pointer that the item can go in, or null, also over the list it's already in. */
function listAt(x: number, y: number, item: LifeItem, allowed: Set<string>): string | null {
  let el = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-item]");
  while (el) {
    const id = el.dataset.item!;
    if (id === item.parentId) return null;
    if (allowed.has(id)) return id;
    el = el.parentElement?.closest<HTMLElement>("[data-item]");
  }
  return null;
}

export function DragArea({ items, children }: { items: LifeItem[]; children: ReactNode }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The last move, to undo. */
  const [last, setLast] = useState<{ id: string; from: string; to: string } | null>(null);
  const { busy, error, run } = useRun();
  const all = flatten(items);
  const find = (id: string | undefined | null) => all.find((i) => i.id === id);

  const move = (item: LifeItem, to: LifeItem, undoing = false) => {
    const from = find(item.parentId);
    const { shared } = item;
    const leaves = shared && shared.id !== to.shared?.id && shared.emails.length > 1;
    if (leaves && !confirm(`Move ${item.text} to ${to.text}? The others in ${shared.name ?? "this list"} will no longer see it${to.shared ? ", unless they're in the other group" : ""}.`)) return;
    setLast(null);
    void run(async () => {
      await moveToList(item, to, items);
      if (from && !undoing) setLast({ id: item.id, from: from.id, to: to.id });
    });
  };

  const activeId = drag?.id;
  useEffect(() => {
    if (!activeId) return;
    const item = pathTo(activeId, items).at(-1);
    const allowed = new Set(item ? listsFor(item, items).map((i) => i.id) : []);
    const over = (x: number, y: number) => (item ? listAt(x, y, item, allowed) : null);
    const onMove = (e: PointerEvent) =>
      setDrag((d) => {
        if (!d) return d;
        const moved = d.moved || Math.hypot(e.clientX - d.startX, e.clientY - d.startY) > THRESHOLD;
        return { ...d, x: e.clientX, y: e.clientY, moved, over: moved ? over(e.clientX, e.clientY) : null };
      });
    const scroll = setInterval(
      () =>
        setDrag((d) => {
          if (!d?.moved) return d;
          const by = d.y < EDGE ? -SCROLL_STEP : d.y > window.innerHeight - EDGE ? SCROLL_STEP : 0;
          if (!by) return d;
          window.scrollBy(0, by);
          return { ...d, over: over(d.x, d.y) };
        }),
      16,
    );
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrag(null);
    const cancel = () => setDrag(null);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", onKey);
    return () => {
      clearInterval(scroll);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", onKey);
    };
  }, [activeId, items]);

  // Apart from the rest: it needs where the drag is now.
  useEffect(() => {
    if (!drag) return;
    const drop = () => {
      setDrag(null);
      if (!drag.moved) return;
      // Let go over its own text: that isn't a click to open it.
      const noClick = (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      window.addEventListener("click", noClick, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", noClick, { capture: true }));
      const item = find(drag.id);
      const to = find(drag.over);
      // After the drag itself: move() can ask something first.
      if (item && to) setTimeout(() => move(item, to));
    };
    window.addEventListener("pointerup", drop);
    return () => window.removeEventListener("pointerup", drop);
  });

  const start = (e: ReactPointerEvent, item: LifeItem) => {
    if (e.button !== 0 || !e.isPrimary || busy) return;
    setDrag({ id: item.id, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, over: null });
  };

  const moving = drag?.moved ? drag : null;
  const target = find(moving?.over);
  const [lastItem, lastFrom, lastTo] = [find(last?.id), find(last?.from), find(last?.to)];
  return (
    <DragContext value={{ dragged: moving?.id ?? null, over: moving?.over ?? null, start }}>
      <div className={`space-y-4 ${drag ? "select-none" : ""}`}>{children}</div>
      {moving && (
        <div
          aria-hidden
          style={{ left: Math.max(8, Math.min(moving.x + 12, window.innerWidth - 232)), top: moving.y - 44 }}
          className="pointer-events-none fixed z-50 w-max max-w-56 truncate rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white shadow-lg"
        >
          {target ? `Move to ${target.text}` : (find(moving.id)?.text ?? "")}
        </div>
      )}
      {/* At the bottom of the window: the list it went to can be far from where you are. */}
      {(busy || error || (lastItem && lastTo)) && (
        <div role="status" className="fixed inset-x-0 bottom-4 z-40 mx-auto flex w-fit max-w-[calc(100vw-2rem)] items-center gap-3 rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {busy ? (
            "Moving…"
          ) : error ? (
            <ErrorText error={error} />
          ) : (
            <>
              <span className="min-w-0 break-words">
                Moved {lastItem!.text} to {lastTo!.text}
              </span>
              {lastFrom && (
                <button type="button" onClick={() => move(lastItem!, lastFrom, true)} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
                  Undo
                </button>
              )}
              <button type="button" onClick={() => setLast(null)} aria-label="Close" className="text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">
                ✕
              </button>
            </>
          )}
        </div>
      )}
    </DragContext>
  );
}

/** What an item in a list needs to be dragged, or null if it can't be. */
export function useDrag(item: LifeItem) {
  const drag = useContext(DragContext);
  if (!drag || !item.parentId || item.doneAt) return null;
  return {
    onHandle: (e: ReactPointerEvent) => drag.start(e, item),
    onText: (e: ReactPointerEvent) => e.pointerType === "mouse" && drag.start(e, item),
  };
}

/** How the <li> of an item looks while something is dragged. */
export function useDropClass(id: string) {
  const drag = useContext(DragContext);
  if (drag?.dragged === id) return "opacity-40";
  return drag?.over === id ? "rounded-lg ring-2 ring-teal-500" : "";
}
