"use client";

import { useState, useTransition, type ReactNode } from "react";
import { addSyllabusEntryAction, type ActionResult } from "@/app/(study)/priorities/actions";
import type { ListPosition } from "@/lib/priorities/types";

/**
 * Wraps a syllabus entry so clicking it offers "Add to top" / "Add to bottom" of the review list
 * (the same list as the Priority topics tab).
 */
export function AddToReviewList({
  title,
  syllabusTopic,
  inList,
  onResult,
  children,
  className = "",
}: {
  title: string;
  syllabusTopic: string;
  inList: boolean;
  onResult: (result: ActionResult) => void;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();

  const add = (position: ListPosition) =>
    startTransition(async () => {
      const result = await addSyllabusEntryAction(title, syllabusTopic, position);
      onResult(result);
      if (result.ok) setOpen(false);
    });

  return (
    <span className={`inline-flex flex-wrap items-center gap-1.5 ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        title={inList ? "On your review list. Click to move it." : "Click to add to your review list"}
        className={`rounded text-left underline-offset-2 hover:text-teal-700 hover:underline dark:hover:text-teal-300 ${
          inList ? "text-teal-700 dark:text-teal-300" : ""
        }`}
      >
        {children}
        {inList && (
          <span aria-label="on review list" className="ml-1 text-xs">
            ✓
          </span>
        )}
      </button>
      {open && (
        <span className="inline-flex gap-1">
          {(["top", "bottom"] as const).map((position) => (
            <button
              key={position}
              type="button"
              disabled={pending}
              onClick={() => add(position)}
              className="rounded bg-teal-600 px-1.5 py-0.5 text-xs font-medium text-white hover:bg-teal-700 disabled:opacity-50"
            >
              {inList ? "Move" : "Add"} to {position}
            </button>
          ))}
        </span>
      )}
    </span>
  );
}
