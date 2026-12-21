"use client";

import { useId, useState } from "react";
import { inputClass } from "@/components/uploads/shared";

/** Choose a ward used before (`wards`, most common first), or type a new one. */
export function WardPicker({ value, wards, onChange }: { value: string; wards: string[]; onChange: (ward: string) => void }) {
  const [open, setOpen] = useState(false);
  // Show every ward until something is typed, also when editing a patient who has one.
  const [typed, setTyped] = useState(false);
  const [active, setActive] = useState(-1);
  const inputId = useId();
  const listId = useId();
  const q = value.trim().toLowerCase();
  const options = typed && q ? wards.filter((w) => w.toLowerCase().includes(q)) : wards;
  const isNew = typed && !!q && !wards.some((w) => w.toLowerCase() === q);
  const showing = open && options.length > 0;

  const choose = (ward: string) => {
    onChange(ward);
    setTyped(false);
    setOpen(false);
    setActive(-1);
  };

  return (
    <div className="relative text-sm">
      <label htmlFor={inputId} className="font-medium">
        Ward
      </label>
      <input
        id={inputId}
        value={value}
        onChange={(e) => {
          onChange(e.target.value);
          setTyped(true);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, options.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if (e.key === "Enter" && showing && options[active]) {
            e.preventDefault();
            choose(options[active]);
          } else if (e.key === "Escape" && showing) {
            // Close the list, not the whole form.
            e.preventDefault();
            setOpen(false);
          }
        }}
        maxLength={100}
        placeholder={wards.length > 0 ? "Choose, or type a new one" : "e.g. D4"}
        role="combobox"
        aria-expanded={showing}
        aria-controls={listId}
        aria-activedescendant={showing && active >= 0 ? `${listId}-${active}` : undefined}
        className={`mt-1 ${inputClass}`}
      />
      {showing && (
        <ul
          id={listId}
          role="listbox"
          aria-label="Used before"
          className="absolute z-10 mt-1 max-h-44 w-full overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
        >
          {options.map((w, i) => (
            <li
              key={w}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              // Keeps the input focused, so the list doesn't close before the click.
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(w)}
              onMouseEnter={() => setActive(i)}
              className={`cursor-pointer break-words px-3 py-2 ${i === active ? "bg-teal-50 dark:bg-teal-950" : ""}`}
            >
              {w}
            </li>
          ))}
        </ul>
      )}
      {isNew && !showing && <p className="mt-1 text-xs text-zinc-500">New ward</p>}
    </div>
  );
}
