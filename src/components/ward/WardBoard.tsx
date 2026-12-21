"use client";

import { useState } from "react";
import { CountBadge } from "@/components/TabNav";
import { deletePatient, movePatient, setDischarged, usePatients } from "@/lib/ward/client";
import { useFirms, useWaitingCount, type Firm } from "@/lib/ward/firms";
import { patientName, wardsOf, WORK_KINDS, type ListId, type Patient, type WorkKind } from "@/lib/ward/types";
import { FirmsDialog } from "./FirmsDialog";
import { LifeAdmin } from "./LifeAdmin";
import { Modal } from "./Modal";
import { MoveDialog } from "./MoveDialog";
import { PatientCard } from "./PatientCard";
import { PatientForm } from "./PatientForm";
import { StickerImage } from "./StickerImage";

const todoCount = (patients: Patient[], kind: WorkKind | null) =>
  patients.reduce((n, p) => n + p.work.filter((w) => !w.doneAt && (!kind || w.kind === kind)).length, 0);

const LIST_KEY = "ward-list";

/** The Life admin tab, among the patient lists (firm ids are never this). */
const LIFE_ADMIN = "life-admin";

/** The list open last time on this device. */
function savedList(): ListId {
  try {
    return localStorage.getItem(LIST_KEY) || null;
  } catch {
    return null;
  }
}

const listTab = (active: boolean) =>
  `max-w-56 truncate rounded-md px-3 py-1.5 text-sm font-medium ${
    active
      ? "bg-white text-teal-700 shadow-sm dark:bg-zinc-950 dark:text-teal-300"
      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
  }`;

/**
 * Ward Management: your own patients, and those of each firm you're in, with a column per ward,
 * and your Life admin list.
 * AuthGate only opens it to people who have the module.
 */
export function WardBoard() {
  const { data: firms, error } = useFirms();
  const [chosen, setChosen] = useState<ListId>(savedList);
  const [showFirms, setShowFirms] = useState(false);
  const mine = firms?.filter((f) => f.membership?.status === "active") ?? [];
  const { data: waiting } = useWaitingCount(mine.filter((f) => f.membership?.role === "admin").map((f) => f.id));
  const life = chosen === LIFE_ADMIN;
  // A firm you've left, or that was deleted, falls back to your own list.
  const list = mine.some((f) => f.id === chosen) ? chosen : null;

  const choose = (next: ListId) => {
    setChosen(next);
    try {
      localStorage.setItem(LIST_KEY, next ?? "");
    } catch {
      // Private browsing: it just isn't remembered.
    }
  };

  // Don't show (or add to) your own list while a firm's is still loading.
  const loading = !!chosen && !life && !firms && !error;

  return (
    <div className="space-y-5">
      {/* The header already shows this title. */}
      <h1 className="sr-only">Ward Management</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="List" className="flex flex-wrap rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
          <button type="button" aria-pressed={!list && !life} onClick={() => choose(null)} className={listTab(!list && !life)}>
            My patients
          </button>
          {mine.map((f) => (
            <button key={f.id} type="button" aria-pressed={list === f.id} onClick={() => choose(f.id)} className={listTab(list === f.id)}>
              {f.name}
            </button>
          ))}
          <button type="button" aria-pressed={life} onClick={() => choose(LIFE_ADMIN)} className={listTab(life)}>
            Life admin
          </button>
        </div>
        <button
          type="button"
          onClick={() => setShowFirms(true)}
          className="flex items-center rounded-md border border-zinc-300 px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
        >
          👥 Firms
          <CountBadge count={waiting} label="waiting to join" tone="amber" />
        </button>
      </div>

      {life ? <LifeAdmin /> : loading ? <p className="text-sm text-zinc-500">Loading…</p> : <Board key={list ?? "own"} list={list} firms={mine} />}

      {showFirms && (
        <FirmsDialog
          firms={firms}
          loadError={error}
          onOpen={(id) => {
            choose(id);
            setShowFirms(false);
          }}
          onClose={() => setShowFirms(false)}
        />
      )}
    </div>
  );
}

function Board({ list, firms }: { list: ListId; firms: Firm[] }) {
  const { data, error } = usePatients(list);
  const [filter, setFilter] = useState<WorkKind | null>(null);
  const [form, setForm] = useState<{ patient?: Patient } | null>(null);
  const [stickerOf, setStickerOf] = useState<Patient | null>(null);
  const [moving, setMoving] = useState<Patient | null>(null);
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
      <button type="button" onClick={() => setForm({})} className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-teal-700">
        ＋ Add patient
      </button>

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
                if (moved && moved.ward !== ward) movePatient(list, moved.id, ward);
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
                    list={list}
                    patient={p}
                    filter={filter}
                    startAdding={p.id === justAdded}
                    onEdit={() => setForm({ patient: p })}
                    onSticker={() => setStickerOf(p)}
                    onMove={firms.length > 0 ? () => setMoving(p) : undefined}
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
                <button type="button" onClick={() => setDischarged(list, p.id, false)} className="font-medium text-teal-700 hover:underline dark:text-teal-300">
                  Put back
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (confirm(`Delete ${patientName(p)}, their ward work and their sticker for good?`)) deletePatient(list, p.id);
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
          list={list}
          patient={form.patient}
          wards={wards}
          onClose={() => setForm(null)}
          onAdded={(id) => {
            setJustAdded(id);
            setFilter(null);
          }}
        />
      )}
      {moving && <MoveDialog patient={moving} list={list} firms={firms} onClose={() => setMoving(null)} />}
      {stickerOf && (
        <Modal title={patientName(stickerOf)} onClose={() => setStickerOf(null)}>
          <StickerImage list={list} patientId={stickerOf.id} className="w-full rounded-md" />
        </Modal>
      )}
    </div>
  );
}
