"use client";

import { createContext, useContext, useEffect, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import { flatten, type LifeItem } from "@/lib/life/items";
import { isPlaced, listsFor, moveToList, pathTo, placeAtTop, type Place } from "@/lib/life/client";
import { ErrorText, useRun } from "./SharedWith";

/**
 * Moving items up and down, and what's in a list also to another list, by dragging them: by the ⠿ (a finger scrolls the page
 * anywhere else), or with a mouse also by its text. Pointer events, because the browser's own drag
 * and drop doesn't work with a finger on every phone. An <li> with data-item can be dropped on.
 */
type Drag = { id: string; startX: number; startY: number; x: number; y: number; moved: boolean; over: Over | null };
/** `mark`: the line that shows where it goes; none when it's held over the name of a list, and goes where it does by itself. */
type Over = Omit<Place, "list"> & { /** Null: at the top. */ list: string | null; mark: { id: string; edge: "top" | "bottom" } | null };

type DragState = { dragged: LifeItem | null; over: Over | null; start: (e: ReactPointerEvent, item: LifeItem) => void };
const DragContext = createContext<DragState | null>(null);

/** How far to move before it's a drag, not a click. */
const THRESHOLD = 6;
/** How long Undo shows. */
const UNDO_MS = 10_000;
/** This near the top or bottom of the window, the page scrolls along. */
const EDGE = 70;
const SCROLL_STEP = 10;
/** This near the top or bottom of an item with a list, it goes beside that item, not in its list. */
const BESIDE = 8;

/** The place under the pointer that the item can go to, or null, also where it already is. */
function placeAt(x: number, y: number, item: LifeItem, allowed: Set<string>, items: LifeItem[]): Over | null {
  const canHold = (list: LifeItem | undefined): list is LifeItem => !!list && (list.id === item.parentId || allowed.has(list.id));
  for (let el = closestItem(document.elementFromPoint(x, y)); el; el = closestItem(el.parentElement)) {
    const [parent, at] = pathTo(el.dataset.item!, items).slice(-2);
    const [list, over] = at ? [parent, at] : [undefined, parent];
    if (!over || over.id === item.id) return null;
    const { top, bottom } = el.getBoundingClientRect();
    const isList = allowed.has(over.id);
    const beside = canHold(list) && (!isList || y < top + BESIDE || y > bottom - BESIDE);
    if (beside) {
      const open = list.items.filter((i) => !i.doneAt && i.id !== item.id);
      const index = open.indexOf(over);
      // Among what's done: at the end of what isn't.
      const next = index < 0 ? undefined : open[y < (top + bottom) / 2 ? index : index + 1];
      const before = next?.id ?? null;
      if (isPlaced(item, list, before)) return null;
      const last = open.at(-1);
      return { list: list.id, before, mark: next ? { id: next.id, edge: "top" } : last ? { id: last.id, edge: "bottom" } : null };
    }
    if (!canHold(over)) continue;
    // Below its last line, also in the space under it: at the end.
    const last = over.items.filter((i) => !i.doneAt && i.id !== item.id).at(-1);
    const line = last && el.querySelector(`[data-item="${CSS.escape(last.id)}"]`);
    if (last && line && y >= line.getBoundingClientRect().bottom) return isPlaced(item, over, null) ? null : { list: over.id, before: null, mark: { id: last.id, edge: "bottom" } };
    return isList ? { list: over.id, before: undefined, mark: null } : null;
  }
  return null;
}

/** The same for an item at the top: only between the others there. */
function placeBetween(y: number, item: LifeItem, shown: LifeItem[]): Over | null {
  const others = shown.filter((i) => i.id !== item.id);
  const next = others.find((i) => {
    const line = document.querySelector(`[data-item="${CSS.escape(i.id)}"]`)?.getBoundingClientRect();
    return line && y < (line.top + line.bottom) / 2;
  });
  const last = others.at(-1);
  const at = shown.indexOf(item);
  if (!last || shown[at + 1] === next) return null;
  return { list: null, before: next?.id ?? null, mark: next ? { id: next.id, edge: "top" } : { id: last.id, edge: "bottom" } };
}
const closestItem = (el: Element | null) => el?.closest<HTMLElement>("[data-item]") ?? null;

/** `shown`: the ones at the top that you can put in another order here. */
export function DragArea({ items, all: everything, shown, children }: { items: LifeItem[]; /** With the deleted ones. */ all: LifeItem[]; shown?: LifeItem[]; children: ReactNode }) {
  const [drag, setDrag] = useState<Drag | null>(null);
  /** The last move, to undo. */
  const [last, setLast] = useState<{ id: string; from: string; before: Place["before"]; to: string } | null>(null);
  const { busy, error, run } = useRun();
  const all = flatten(items);
  const find = (id: string | undefined | null) => all.find((i) => i.id === id);

  const move = (item: LifeItem, to: LifeItem, before: Place["before"], undoing = false) => {
    const from = find(item.parentId);
    const { shared } = item;
    const leaves = shared && shared.id !== to.shared?.id && shared.emails.length > 1;
    if (leaves && !confirm(`Move ${item.text} to ${to.text}? The others in ${shared.name ?? "this list"} will no longer see it${to.shared ? ", unless they're in the other group" : ""}.`)) return;
    setLast(null);
    // To put it back where it was, unless that list is by date.
    const hadOrder = typeof item.order === "number";
    const nextId = from?.items[from.items.indexOf(item) + 1]?.id ?? null;
    void run(async () => {
      await moveToList(item, to, before, everything);
      if (from && from.id !== to.id && !undoing) setLast({ id: item.id, from: from.id, before: hadOrder ? nextId : undefined, to: to.id });
    });
  };

  useEffect(() => {
    if (!last) return;
    const timer = setTimeout(() => setLast(null), UNDO_MS);
    return () => clearTimeout(timer);
  }, [last]);

  const activeId = drag?.id;
  useEffect(() => {
    if (!activeId) return;
    const item = pathTo(activeId, items).at(-1);
    const isTop = items.some((i) => i.id === activeId);
    const allowed = new Set(item ? listsFor(item, items).map((i) => i.id) : []);
    const over = (x: number, y: number) => (!item ? null : isTop ? placeBetween(y, item, shown ?? []) : placeAt(x, y, item, allowed, items));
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
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Not the card it's on as well.
      e.preventDefault();
      setDrag(null);
    };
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
  }, [activeId, items, shown]);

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
      const { over } = drag;
      if (item && over?.list === null) return placeAtTop(item, over.before ?? null, shown ?? [], items);
      const to = find(over?.list);
      // After the drag itself: move() can ask something first.
      if (item && over && to) setTimeout(() => move(item, to, over.before));
    };
    window.addEventListener("pointerup", drop);
    return () => window.removeEventListener("pointerup", drop);
  });

  const start = (e: ReactPointerEvent, item: LifeItem) => {
    if (e.button !== 0 || !e.isPrimary || busy) return;
    setDrag({ id: item.id, startX: e.clientX, startY: e.clientY, x: e.clientX, y: e.clientY, moved: false, over: null });
  };

  const moving = drag?.moved ? drag : null;
  const dragged = find(moving?.id) ?? null;
  const target = moving?.over && moving.over.list !== dragged?.parentId ? find(moving.over.list) : undefined;
  const [lastItem, lastFrom, lastTo] = [find(last?.id), find(last?.from), find(last?.to)];
  return (
    <DragContext value={{ dragged, over: moving?.over ?? null, start }}>
      <div className={`space-y-4 ${drag ? "select-none" : ""}`}>{children}</div>
      {moving && (
        <div
          aria-hidden
          style={{ left: Math.max(8, Math.min(moving.x + 12, window.innerWidth - 232)), top: moving.y - 44 }}
          className="pointer-events-none fixed z-50 w-max max-w-56 truncate rounded-md bg-teal-700 px-3 py-1.5 text-sm font-medium text-white shadow-lg"
        >
          {target ? `Move to ${target.text}` : (dragged?.text ?? "")}
        </div>
      )}
      {/* At the bottom of the window: the list it went to can be far from where you are. */}
      {!moving && (busy || error || (lastItem && lastTo)) && (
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
                <button type="button" onClick={() => move(lastItem!, lastFrom, last?.before, true)} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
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

/** What an item needs to be dragged, or null if it can't be. */
export function useDrag(item: LifeItem) {
  const drag = useContext(DragContext);
  if (!drag || item.doneAt) return null;
  return {
    onHandle: (e: ReactPointerEvent) => drag.start(e, item),
    onText: (e: ReactPointerEvent) => e.pointerType === "mouse" && drag.start(e, item),
  };
}

/** How the <li> of an item looks while something is dragged. `top`: one at the top, with space between them. */
export function useDropClass(id: string, top: boolean) {
  const drag = useContext(DragContext);
  if (!drag?.dragged) return "";
  const { dragged, over } = drag;
  // Over it, so that nothing shifts.
  const edge = over?.mark?.id === id ? over.mark.edge : null;
  const place = edge && { top: top ? "before:-top-1.5" : "before:-top-px", bottom: top ? "before:-bottom-1.5" : "before:-bottom-px" }[edge];
  const mark = place ? `relative before:absolute before:inset-x-0 before:h-0.5 before:bg-teal-500 ${place}` : "";
  if (dragged.id === id) return `opacity-40 ${mark}`;
  return over?.list === id && id !== dragged.parentId ? "rounded-lg ring-2 ring-teal-500" : mark;
}
