"use client";

import { useState } from "react";
import { deletePatient, movePatient, setDischarged, usePatients } from "@/lib/ward/client";
import { patientName, wardsOf, WORK_KINDS, type Patient, type WorkKind } from "@/lib/ward/types";
import { Modal } from "./Modal";
import { PatientCard } from "./PatientCard";
import { PatientForm } from "./PatientForm";
import { StickerImage } from "./StickerImage";

const todoCount = (patients: Patient[], kind: WorkKind | null) =>
  patients.reduce((n, p) => n + p.work.filter((w) => !w.doneAt && (!kind || w.kind === kind)).length, 0);

/** Ward Management: your own patients, a column per ward. AuthGate only opens it to people who have the module. */
export function WardBoard() {
  const { data, error } = usePatients();
  const [filter, setFilter] = useState<WorkKind | null>(null);
  const [form, setForm] = useState<{ patient?: Patient } | null>(null);
  const [stickerOf, setStickerOf] = useState<Patient | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [dropWard, setDropWard] = useState<string | null>(null);

  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">Couldn&apos;t load your patients: {error}</p>;
  if (!data) return <p className="text-sm text-zinc-500">Loading…</p>;

  const current = data.filter((p) => !p.dischargedAt);
  const discharged = data.filter((p) => p.dischargedAt).sort((a, b) => b.dischargedAt!.localeCompare(a.dischargedAt!));
  const wards = wardsOf(current);
  const shown = filter ? current.filter((p) => todoCount([p], filter) > 0) : current;
  const shownWards = wardsOf(shown);
  const filters = [{ kind: null, label: "All work", icon: "" }, ...WORK_KINDS];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* The header already shows this title. */}
        <h1 className="sr-only">Ward Management</h1>
        <button type="button" onClick={() => setForm({})} className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-teal-700">
          ＋ Add patient
        </button>
      </div>

      {current.length > 0 && (
        <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
          {filters.map((f) => (
            <button
              key={f.label}
              type="button"
              aria-pressed={filter === f.kind}
              onClick={() => setFilter(f.kind)}
              className={`rounded-full border px-3 py-1 text-sm ${
                filter === f.kind
                  ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
                  : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
              }`}
            >
              {f.icon} {f.label} <span className="tabular-nums opacity-70">{todoCount(current, f.kind)}</span>
            </button>
          ))}
        </div>
      )}

      {shown.length === 0 && (
        <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {current.length === 0 ? "No patients yet. Add one, with the ward they're in, and then the work to do for them." : "Nothing left to do here."}
        </p>
      )}

      {/* A column per ward; on a phone, the wards are under each other. */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:overflow-x-auto sm:pb-3">
        {shownWards.map((ward) => {
          const patients = shown.filter((p) => p.ward === ward);
          return (
            <section
              key={ward}
              aria-label={ward}
              onDragOver={(e) => {
                e.preventDefault();
                setDropWard(ward);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropWard(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDropWard(null);
                const moved = current.find((p) => p.id === e.dataTransfer.getData("text/plain"));
                if (moved && moved.ward !== ward) movePatient(moved.id, ward);
              }}
              className={`rounded-xl bg-zinc-100 p-3 sm:w-80 sm:shrink-0 dark:bg-zinc-900/60 ${dropWard === ward ? "ring-2 ring-teal-500" : ""}`}
            >
              <h2 className="mb-2 flex items-baseline justify-between gap-2 px-1 font-semibold">
                <span className="min-w-0 break-words">{ward}</span>
                <span className="shrink-0 text-xs font-normal text-zinc-500 dark:text-zinc-400">
                  {patients.length} {patients.length === 1 ? "patient" : "patients"} · {todoCount(patients, filter)} to do
                </span>
              </h2>
              <div className="space-y-2">
                {patients.map((p) => (
                  <PatientCard
                    key={p.id}
                    patient={p}
                    filter={filter}
                    startAdding={p.id === justAdded}
                    onEdit={() => setForm({ patient: p })}
                    onSticker={() => setStickerOf(p)}
                  />
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {discharged.length > 0 && (
        <details className="max-w-2xl text-sm">
          <summary className="cursor-pointer font-medium text-zinc-600 dark:text-zinc-300">Discharged ({discharged.length})</summary>
          <ul className="mt-2 divide-y divide-zinc-200 dark:divide-zinc-800">
            {discharged.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                <span className="min-w-0 flex-1 break-words">
                  {patientName(p)} <span className="text-zinc-500">{[p.folderNumber, p.ward].filter(Boolean).join(" · ")}</span>
                </span>
                <button type="button" onClick={() => setDischarged(p.id, false)} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
                  Put back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Delete ${patientName(p)}, their ward work and their sticker for good?`)) deletePatient(p.id);
                  }}
                  className="text-zinc-500 hover:text-rose-600 hover:underline"
                >
                  Delete
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}

      {form && (
        <PatientForm
          patient={form.patient}
          wards={wards}
          onClose={() => setForm(null)}
          onAdded={(id) => {
            setJustAdded(id);
            setFilter(null);
          }}
        />
      )}
      {stickerOf && (
        <Modal title={patientName(stickerOf)} onClose={() => setStickerOf(null)}>
          <StickerImage patientId={stickerOf.id} className="w-full rounded-md" />
        </Modal>
      )}
    </div>
  );
}
