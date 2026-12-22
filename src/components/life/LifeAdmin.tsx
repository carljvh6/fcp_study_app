"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from "react";
import { DATE_INPUT_CLASS, DueDate, DueInput } from "@/components/DueDate";
import { DeletedItems } from "@/components/DeletedItems";
import { Modal } from "@/components/Modal";
import { StoredPicture } from "@/components/StoredPicture";
import { cleanPlan, tomorrow, validDay, type Repeat, type Times } from "@/lib/due";
import { shrinkPicture } from "@/lib/picture";
import { addLifeItem, deleteLifeItem, listsAbove, MAX_DEPTH, pathTo, restoreLifeItem, setLifeDone, setLifePicture, setPermanent, sortByDate, updateLifeItem, useLifeItems } from "@/lib/life/client";
import { flatten, flattenAll, picturePath, type LifeItem, type ListId } from "@/lib/life/items";
import { isMine, type SharedList } from "@/lib/life/shared";
import { useShownList } from "@/lib/shownList";
import { DragArea, useDrag, useDropClass } from "./DragItems";
import { GroupsDialog } from "./GroupsDialog";
import { People, WhoSees } from "./SharedWith";

// text-base on phones: iOS zooms the page into any smaller input.
const textInput =
  "w-full min-w-0 rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-base outline-none focus:border-teal-500 sm:text-sm dark:border-zinc-700 dark:bg-zinc-900";
const modalButton = "rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800";
const smallButton = "rounded px-1.5 py-1 text-xs text-zinc-500 hover:bg-zinc-100 hover:text-teal-700 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-teal-300";

/** Below an item's name, about its list. */
const listButton =
  "rounded-md bg-zinc-100 px-2 py-1 text-xs font-medium text-zinc-700 tabular-nums hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700";
const PERMANENT_HINT = "The list always stays, e.g. for shopping. You only tick off what's in it.";

const MINIMISED_KEY = "life-minimised";

/** The items whose lists are minimised on this device. */
function savedMinimised(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(MINIMISED_KEY) ?? "[]");
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}
function saveMinimised(id: string, minimised: boolean) {
  const others = savedMinimised().filter((i) => i !== id);
  try {
    // The latest ones: items that are gone would pile up.
    localStorage.setItem(MINIMISED_KEY, JSON.stringify(minimised ? [...others, id].slice(-200) : others));
  } catch {
    // Private browsing: it just isn't remembered.
  }
}

/** Life Admin: your own to-do list, which only you see, and those of your groups. AuthGate only opens it to people who have the module. */
export function LifeAdmin() {
  /** The item whose card is open. */
  const [openId, setOpenId] = useState<string | null>(null);
  /** What it shows: everything ("all"), only your own ("me"), or a group's (its id). */
  const [chosen, choose] = useShownList("life-shown");
  const [showGroups, setShowGroups] = useState(false);
  const [showDeleted, setShowDeleted] = useState(false);
  const { data, error } = useLifeItems();
  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">Couldn&apos;t load your list: {error}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;
  const { items, all, groups, ordered } = data;
  // A group you're no longer in: show everything.
  const shown = chosen === "me" || groups.some((g) => g.id === chosen) ? chosen! : "all";
  const isShown = (i: LifeItem, what: string) => what === "all" || (what === "me" ? !i.shared : i.shared?.id === what);
  const visible = items.filter((i) => isShown(i, shown));
  const todo = visible.filter((i) => !i.doneAt);
  const done = visible.filter((i) => i.doneAt);
  const path = openId ? pathTo(openId, items) : [];
  const opened = path.at(-1);
  const parent = path.at(-2);
  return (
    <div className="max-w-2xl space-y-4">
      {/* The header already shows this title. */}
      <h1 className="sr-only">Life Admin</h1>
      <div className="flex flex-wrap items-center gap-1.5">
        <div role="group" aria-label="Whose lists" className="contents">
          {[{ id: "all", name: "All" }, { id: "me", name: "Just me" }, ...groups.map((g) => ({ id: g.id, name: g.name }))].map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={shown === f.id}
              onClick={() => choose(f.id)}
              className={`max-w-full rounded-full border px-3 py-1 text-sm break-words ${
                shown === f.id
                  ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {f.name} <span className="tabular-nums opacity-70">{items.filter((i) => !i.doneAt && isShown(i, f.id)).length}</span>
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setShowGroups(true)} className="rounded-md border border-zinc-300 px-3 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          👥 Groups
        </button>
        <button type="button" onClick={() => setShowDeleted(true)} className="rounded-md border border-zinc-300 px-3 py-1 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          🗑️ Deleted items
        </button>
      </div>
      {/* The key: with another filter, it starts on that group. */}
      <AddItem key={shown} parent={null} placeholder="e.g. Shopping at Woolies" groups={groups} group={shown === "all" || shown === "me" ? null : shown} choose={shown === "all"} />
      {ordered && todo.length > 1 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          In your own order.{" "}
          <button type="button" onClick={sortByDate} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
            Sort by date
          </button>
        </p>
      )}
      <DragArea items={items} all={all} shown={todo}>
        {todo.length === 0 ? (
          <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
            Nothing to do. Add something, and give it its own list with ＋ List.
          </p>
        ) : (
          <ul className="space-y-2">
            {todo.map((i) => (
              <Line key={i.id} id={i.id} top className="rounded-lg border border-zinc-200 bg-white px-3 py-2 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
                <Item item={i} depth={1} all={all} groups={groups} onOpen={setOpenId} />
              </Line>
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <details>
            <summary className="cursor-pointer text-sm font-medium text-zinc-600 dark:text-zinc-300">Done ({done.length})</summary>
            <ul className="mt-2 space-y-1 px-3">
              {done.map((i) => (
                <li key={i.id}>
                  <Item item={i} depth={1} all={all} groups={groups} onOpen={setOpenId} />
                </li>
              ))}
            </ul>
          </details>
        )}
      </DragArea>
      {opened && (
        <Modal key={opened.id} title={opened.text} onClose={() => setOpenId(null)}>
          {parent && (
            <button type="button" onClick={() => setOpenId(parent.id)} className="mb-2 text-sm text-teal-700 hover:underline dark:text-teal-300">
              ‹ {parent.text}
            </button>
          )}
          <DragArea items={items} all={all}>
            <Item card item={opened} depth={path.length} all={all} groups={groups} onOpen={setOpenId} />
          </DragArea>
          {/* A list is shared as a whole. */}
          {!parent && <WhoSees item={opened} groups={groups} all={all} />}
          {!parent && opened.shared && !opened.shared.name && <People list={opened.shared} what={opened.text} />}
        </Modal>
      )}
      {showGroups && (
        <GroupsDialog
          groups={groups}
          items={items}
          all={all}
          onShow={(id) => {
            choose(id);
            setShowGroups(false);
          }}
          onClose={() => setShowGroups(false)}
        />
      )}
      {showDeleted && (
        <DeletedItems
          rows={flattenAll(all).flatMap((i) => {
            if (!i.deleted || !isShown(i, shown)) return [];
            const above = listsAbove(i, all);
            const count = flatten(i.items).length;
            const details = [
              above[0] && `in ${above[0].text}`,
              count > 0 && `with ${count} ${count === 1 ? "subitem" : "subitems"}`,
              i.shared?.name,
              above.some((a) => a.deleted) && "its list is deleted too, and comes back with it",
            ];
            return [{ id: i.id, text: i.text, detail: details.filter(Boolean).join(" · "), deleted: i.deleted, onRestore: () => restoreLifeItem(i, all) }];
          })}
          onClose={() => setShowDeleted(false)}
        />
      )}
    </div>
  );
}

/** A line of a list, which something from another list can be dropped on. */
function Line({ id, top = false, className = "", children }: { id: string; top?: boolean; className?: string; children: ReactNode }) {
  return (
    <li data-item={id} className={`${className} ${useDropClass(id, top)}`}>
      {children}
    </li>
  );
}

/** An item with its list. `card`: as the inside of its own card, which has its text as the title. */
function Item({ item, depth, all, groups, card = false, onOpen }: { item: LifeItem; depth: number; all: LifeItem[]; groups: SharedList[]; card?: boolean; onOpen: (id: string | null) => void }) {
  const [expanded, setExpanded] = useState(() => !savedMinimised().includes(item.id));
  const setOpen = (value: boolean) => {
    setExpanded(value);
    saveMinimised(item.id, !value);
  };
  const open = card || expanded;
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [viewing, setViewing] = useState(false);
  const [pictureError, setPictureError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const left = item.items.filter((i) => !i.doneAt).length;
  const hasList = item.items.length > 0;
  const permanent = depth === 1 && !!item.permanent && !item.doneAt;
  const canBePermanent = depth === 1 && !item.doneAt;
  // A permanent list keeps what's done apart, for the next time.
  const listed = permanent ? item.items.filter((i) => !i.doneAt) : item.items;
  const kept = permanent ? item.items.filter((i) => i.doneAt) : [];
  const drag = useDrag(item);
  const canAdd = depth < MAX_DEPTH && !item.doneAt;

  const pickPicture = (file: File) => {
    setPictureError(null);
    shrinkPicture(file)
      .then((picture) => setLifePicture(item, picture, all))
      .catch((err: unknown) => setPictureError(err instanceof Error ? err.message : String(err)));
  };

  return (
    <>
      <PictureInput input={picker} onPick={pickPicture} />
      <div className="flex flex-wrap items-start gap-x-1">
        {editing ? (
          <EditText item={item} onClose={() => setEditing(false)} />
        ) : (
          <div className="flex min-w-32 flex-1 items-start text-sm">
            {drag && !card && (
              <span
                onPointerDown={drag.onHandle}
                title={depth === 1 ? "Drag up or down" : "Drag up or down, or to another list"}
                className="-ml-2 flex h-7 w-7 shrink-0 cursor-grab touch-none items-center justify-center text-base text-zinc-400 select-none hover:text-teal-700 dark:text-zinc-500 dark:hover:text-teal-300"
              >
                ⠿
              </span>
            )}
            {permanent ? (
              <span title="Permanent: tick off what's in it" className="shrink-0 py-1 pr-2">
                <span role="img" aria-label="Permanent">
                  📌
                </span>
                {card && " Permanent list"}
              </span>
            ) : (
              // Padding around the box: easier to hit on a phone, and not the text beside it.
              <label className={`flex shrink-0 cursor-pointer items-start gap-2 py-1 pr-2 ${drag && !card ? "pl-1" : "-ml-2 pl-2"}`}>
                <input
                  type="checkbox"
                  checked={!!item.doneAt}
                  onChange={(e) => setLifeDone(item, e.target.checked, all)}
                  aria-label={card ? undefined : item.text}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-teal-600"
                />
                {card && "Done"}
              </label>
            )}
            {!card && (
              <button
                type="button"
                onClick={() => onOpen(item.id)}
                onPointerDown={drag?.onText}
                aria-label={`Open ${item.text}`}
                className={`min-w-0 flex-1 cursor-pointer py-1 text-left break-words hover:underline ${
                  item.doneAt ? "text-zinc-400 line-through dark:text-zinc-500" : depth === 1 ? "font-medium" : ""
                }`}
              >
                {item.text}
              </button>
            )}
          </div>
        )}
        <span className="ml-auto flex flex-wrap items-start justify-end">
          {/* What's in a list comes back with the list, so doesn't repeat by itself. */}
          <DueDate
            plan={{ due: item.due, repeat: item.repeat ?? null, timeFrom: item.timeFrom ?? null, timeTo: item.timeTo ?? null }}
            what={item.text}
            done={!!item.doneAt}
            canRepeat={depth === 1 && !permanent}
            hasTimes
            label="Date"
            onChange={(plan) => updateLifeItem(item, { plan })}
          />
          {canAdd && !card && (
            <button
              type="button"
              onClick={() => {
                setAdding(true);
                setOpen(true);
              }}
              aria-label={`Add to the list of ${item.text}`}
              className={smallButton}
            >
              ＋ List
            </button>
          )}
          {!item.doneAt && !item.pictureId && (
            <button
              type="button"
              onClick={() => picker.current?.click()}
              aria-label={`Add a picture to ${item.text}`}
              title="Add a picture, e.g. of a written list"
              className={`${smallButton} opacity-60 hover:opacity-100`}
            >
              📷
            </button>
          )}
          {item.doneAt && item.pictureId && (
            <button type="button" onClick={() => setViewing(true)} className={smallButton}>
              Picture
            </button>
          )}
          {depth === 1 && !card && !item.doneAt && <WhoSees compact item={item} groups={groups} all={all} />}
          <button type="button" onClick={() => setEditing(true)} aria-label={`Edit ${item.text}`} className={smallButton}>
            Edit
          </button>
          {/* An item someone else shared by itself: you leave it, on its card. */}
          {(item.parentId || !item.shared || item.shared.name || isMine(item.shared)) && (
            <button
              type="button"
              onClick={() => {
                const others = !item.parentId && item.shared && item.shared.emails.length > 1 ? " It goes for everyone it's shared with." : "";
                if ((hasList || others || permanent) && !confirm(`Delete ${item.text}${hasList ? " and everything in its list" : ""}?${others} You can restore it under Deleted items.`)) return;
                if (card) onOpen(item.parentId);
                deleteLifeItem(item);
              }}
              aria-label={`Delete ${item.text}`}
              className={`${smallButton} hover:text-rose-600`}
            >
              Delete
            </button>
          )}
        </span>
      </div>
      {hasList && !card && (
        <div className="mb-1 ml-6 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setOpen(!open)}
            aria-expanded={open}
            aria-label={`${open ? "Hide" : "Show"} the list of ${item.text}`}
            className={listButton}
          >
            {open ? "▾ Hide list" : "▸ Show list"} ({left} left)
          </button>
          {canBePermanent && !permanent && (
            <button type="button" onClick={() => setPermanent(item, true)} aria-label={`Make ${item.text} permanent`} title={PERMANENT_HINT} className={listButton}>
              📌 Make permanent
            </button>
          )}
        </div>
      )}
      {card && canBePermanent && (
        <div className="mt-2 text-sm">
          <button type="button" onClick={() => setPermanent(item, !permanent)} className={modalButton}>
            {permanent ? "Stop keeping it permanently" : "📌 Make permanent"}
          </button>
          {!permanent && <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">{PERMANENT_HINT}</p>}
        </div>
      )}
      {pictureError && (
        <p role="alert" className="text-sm text-rose-600 dark:text-rose-400">
          {pictureError}
        </p>
      )}
      {item.pictureId && !item.doneAt && (
        <button type="button" onClick={() => setViewing(true)} title="Show the picture" className="mb-1 ml-6 block">
          <StoredPicture path={picturePath(item.shared?.id ?? null, item.pictureId)} alt={`Picture of ${item.text}`} className="max-h-32 rounded-md" />
        </button>
      )}
      {viewing && item.pictureId && (
        <Modal title={item.text} onClose={() => setViewing(false)}>
          <StoredPicture path={picturePath(item.shared?.id ?? null, item.pictureId)} alt={item.text} className="w-full rounded-md" />
          <div className="mt-3 flex gap-2">
            <button type="button" onClick={() => picker.current?.click()} className={modalButton}>
              Replace picture
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirm("Remove this picture?")) return;
                setViewing(false);
                void setLifePicture(item, null, all);
              }}
              className={modalButton}
            >
              Remove picture
            </button>
          </div>
        </Modal>
      )}
      {open && (hasList || adding || (card && canAdd)) && (
        <div className={card ? "mt-2" : "mb-1 ml-2 border-l border-zinc-200 pl-3 dark:border-zinc-800"}>
          {card && <h3 className="text-sm font-semibold">Subitems</h3>}
          <ul>
            {listed.map((i) => (
              <Line key={i.id} id={i.id}>
                <Item item={i} depth={depth + 1} all={all} groups={groups} onOpen={onOpen} />
              </Line>
            ))}
          </ul>
          {card && canAdd && <AddItem parent={item} placeholder="Add a subitem" />}
          {adding && <AddItem parent={item} placeholder={`Add to ${item.text}`} onClose={() => setAdding(false)} />}
          {kept.length > 0 && (
            <details className="my-1">
              <summary className="cursor-pointer text-xs font-medium text-zinc-600 dark:text-zinc-300">Done ({kept.length})</summary>
              <ul>
                {kept.map((i) => (
                  <li key={i.id}>
                    <Item item={i} depth={depth + 1} all={all} groups={groups} onOpen={onOpen} />
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => {
                  if (confirm(`Delete what's done in ${item.text} (${kept.length})? You can restore it under Deleted items.`)) kept.forEach(deleteLifeItem);
                }}
                className={smallButton}
              >
                Delete all done
              </button>
            </details>
          )}
        </div>
      )}
    </>
  );
}

/** Phones offer the camera or the photo library for this. */
function PictureInput({ input, onPick }: { input: RefObject<HTMLInputElement | null>; onPick: (file: File) => void }) {
  return (
    <input
      ref={input}
      type="file"
      accept="image/*"
      className="hidden"
      onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) onPick(file);
      }}
    />
  );
}

function EditText({ item, onClose }: { item: LifeItem; onClose: () => void }) {
  const [text, setText] = useState(item.text);
  const save = () => {
    if (text.trim() && text.trim() !== item.text) updateLifeItem(item, { text });
    onClose();
  };
  return (
    <input
      autoFocus
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === "Enter") save();
        if (e.key === "Escape") {
          // Not the card it's in as well.
          e.preventDefault();
          onClose();
        }
      }}
      maxLength={500}
      aria-label="Item"
      className={`${textInput} flex-1`}
    />
  );
}

/** Stays open after each item, to type in several. With onClose, it's the form inside an item's list. */
function AddItem({
  parent,
  placeholder,
  groups = [],
  group = null,
  choose = false,
  onClose,
}: {
  parent: LifeItem | null;
  placeholder: string;
  groups?: SharedList[];
  /** At the top: the group it goes in, or null for your own. */
  group?: ListId;
  /** Whether to ask which group. */
  choose?: boolean;
  onClose?: () => void;
}) {
  const [into, setInto] = useState<ListId>(group);
  const [text, setText] = useState("");
  // Items at the top are for tomorrow, unless you change or clear it. What's in a list only gets a date if you set one on its line.
  const [due, setDue] = useState(() => (parent ? "" : tomorrow()));
  const [repeat, setRepeat] = useState<Repeat | null>(null);
  const [times, setTimes] = useState<Times>({});
  const [picture, setPicture] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const pictureUrl = picture?.url;
  useEffect(() => () => void (pictureUrl && URL.revokeObjectURL(pictureUrl)), [pictureUrl]);

  const pickPicture = (file: File) => {
    setError(null);
    shrinkPicture(file)
      .then((blob) => setPicture({ blob, url: URL.createObjectURL(blob) }))
      .catch((err: unknown) => setError(err instanceof Error ? err.message : String(err)));
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() && !picture) return;
    void addLifeItem(text, cleanPlan({ due: validDay(due) ? due : null, repeat, ...times }), parent, picture?.blob ?? null, groups.some((g) => g.id === into) ? into : null);
    setPicture(null);
    setText("");
    setDue(parent ? "" : tomorrow());
    setRepeat(null);
    setTimes({});
  };
  return (
    <form onSubmit={submit} autoComplete="off" className="flex flex-wrap items-start gap-2 py-1">
      <div className="min-w-40 flex-1">
        <input
          autoFocus={!!onClose}
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={500}
          aria-label={parent ? "Add to this list" : "Add to life admin"}
          placeholder={placeholder}
          className={textInput}
        />
      </div>
      {!parent && <DueInput due={due} repeat={repeat} onDue={setDue} onRepeat={setRepeat} times={times} onTimes={setTimes} />}
      {choose && groups.length > 0 && (
        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          For
          <select aria-label="Who it's for" value={into ?? ""} onChange={(e) => setInto(e.target.value || null)} className={`max-w-40 ${DATE_INPUT_CLASS}`}>
            <option value="">Just me</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <PictureInput input={picker} onPick={pickPicture} />
      <button type="button" onClick={() => picker.current?.click()} title="Add a picture, e.g. of a written list" className={modalButton}>
        📷 Picture
      </button>
      <button type="submit" disabled={!text.trim() && !picture} className="rounded-md bg-teal-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-teal-700 disabled:opacity-50">
        Add
      </button>
      {onClose && (
        <button type="button" onClick={onClose} className="rounded-md px-2 py-1.5 text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
          Close
        </button>
      )}
      {picture && (
        <div className="flex basis-full items-start gap-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local blob */}
          <img src={picture.url} alt="The new picture" className="max-h-32 rounded-md" />
          <button type="button" onClick={() => setPicture(null)} className={smallButton}>
            Remove
          </button>
        </div>
      )}
      {error && (
        <p role="alert" className="basis-full text-sm text-rose-600 dark:text-rose-400">
          {error}
        </p>
      )}
    </form>
  );
}
