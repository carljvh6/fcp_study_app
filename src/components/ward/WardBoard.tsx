"use client";

import { useState, type ReactNode } from "react";
import { DeletedItems } from "@/components/DeletedItems";
import { CountBadge } from "@/components/TabNav";
import { movePatient, setPatientDeleted, setWorkDeleted, usePatients } from "@/lib/ward/client";
import { useFirmMembers, useFirms, useWaitingCount, type Firm } from "@/lib/ward/firms";
import { followUpInFilter, inFilter, LEFT_KINDS, LEVELS, openFollowUp, patientName, wardsOf, WORK_KINDS, type FollowUpKind, type LeftHow, type ListId, type Patient, type WorkFilter } from "@/lib/ward/types";
import { useAppearance } from "@/lib/appearance";
import { useShownList } from "@/lib/shownList";
import { useMinimised } from "@/lib/ward/minimised";
import { inOrder, placePatient, usePatientOrder } from "@/lib/ward/order";
import { rankWards, useWardNames } from "@/lib/ward/wards";
import { COLUMN, DragCards, useIsOver } from "./DragCards";
import { FirmsDialog } from "./FirmsDialog";
import { LeaveDialog } from "./LeaveDialog";
import { LeftCard } from "./LeftCard";
import { Modal } from "@/components/Modal";
import { MoveDialog } from "./MoveDialog";
import { NameCard, PatientCard } from "./PatientCard";
import { PatientForm } from "./PatientForm";
import { PicturesDialog } from "./PicturesDialog";
import { ScanDialog } from "./ScanDialog";
import { StickerImage } from "./StickerImage";
import { TeamDialog } from "./TeamDialog";

/** Of a discharged patient, it counts their follow-up and all their work, once that's due. */
const todoCount = (patients: Patient[], filter: WorkFilter) =>
  patients.reduce((n, p) => {
    if (!p.left) return n + p.work.filter((w) => !w.doneAt && inFilter(w, filter)).length;
    if (!openFollowUp(p) || !followUpInFilter(p, filter)) return n;
    return n + (filter.kind || filter.level ? 0 : 1) + p.work.filter((w) => !w.doneAt && inFilter(w, { ...filter, day: null })).length;
  }, 0);

const NO_FILTER: WorkFilter = { kind: null, level: null, day: null };

/** Discharged patients whose follow-up is due come first. */
const followUpDue = (p: Patient) => !!openFollowUp(p) && followUpInFilter(p, { ...NO_FILTER, day: "today" });

/** Still to be seen at MOPD. They're in the column for discharged patients too. */
const forMopd = (p: Patient) => p.left?.how === "discharged" && openFollowUp(p)?.kind === "mopd";

const DAYS: { day: WorkFilter["day"]; label: string }[] = [
  { day: null, label: "All" },
  { day: "today", label: "Today" },
  { day: "tomorrow", label: "Tomorrow" },
];

const listTab = (active: boolean) =>
  `max-w-56 truncate rounded-md px-3 py-1.5 text-sm font-medium ${
    active
      ? "bg-white text-teal-700 shadow-sm dark:bg-zinc-950 dark:text-teal-300"
      : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
  }`;

/**
 * Ward Management: your own patients, and those of each firm you're in, with a column per ward.
 * AuthGate only opens it to people who have the module.
 */
export function WardBoard() {
  const { data: firms, error } = useFirms();
  const [chosen, choose] = useShownList("ward-list");
  const [showFirms, setShowFirms] = useState(false);
  const mine = firms?.filter((f) => f.membership?.status === "active" && !f.archived) ?? [];
  const { data: waiting } = useWaitingCount(mine.filter((f) => f.membership?.role === "admin").map((f) => f.id));
  // A firm you've left, or that was deleted, falls back to your own list.
  const list = mine.some((f) => f.id === chosen) ? chosen : null;

  // Don't show (or add to) your own list while a firm's is still loading.
  const loading = !!chosen && !firms && !error;

  return (
    <div className="space-y-5">
      {/* The header already shows this title. */}
      <h1 className="sr-only">Ward Management</h1>
      <div className="flex flex-wrap items-center gap-2">
        <div role="group" aria-label="Patient list" className="flex flex-wrap rounded-lg bg-zinc-100 p-0.5 dark:bg-zinc-800">
          <button type="button" aria-pressed={!list} onClick={() => choose("")} className={listTab(!list)}>
            My patients
          </button>
          {mine.map((f) => (
            <button key={f.id} type="button" aria-pressed={list === f.id} onClick={() => choose(f.id)} className={listTab(list === f.id)}>
              {f.name}
            </button>
          ))}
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

      {loading ? <p className="text-sm text-zinc-500">Loading…</p> : <Board key={list ?? "own"} list={list} firms={mine} />}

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
  // Asked for first, so it's there when the patients are.
  const { data: order } = usePatientOrder(list);
  const { data: all, error } = usePatients(list);
  const { data: wardNames } = useWardNames();
  const { data: members } = useFirmMembers(list);
  const [filter, setFilter] = useState<WorkFilter>(NO_FILTER);
  const [form, setForm] = useState<{ patient?: Patient } | null>(null);
  const [stickerOf, setStickerOf] = useState<Patient | null>(null);
  const [picturesOf, setPicturesOf] = useState<string | null>(null);
  const [teamOf, setTeamOf] = useState<Patient | null>(null);
  const [moving, setMoving] = useState<Patient | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [scanning, setScanning] = useState(false);
  const { wards: layout } = useAppearance();
  const { isMinimised, minimise } = useMinimised(list);
  const [leaving, setLeaving] = useState<{ patient: Patient; how: LeftHow; followUp?: FollowUpKind } | null>(null);

  if (error) return <p className="text-sm text-rose-600 dark:text-rose-400">Couldn&apos;t load your patients: {error}</p>;
  if (!all) return <p className="text-sm text-zinc-500">Loading…</p>;

  const data = inOrder(all.filter((p) => !p.deleted), order ?? []);
  const opened = data.find((p) => p.id === openId);
  const pictured = data.find((p) => p.id === picturesOf);
  const current = data.filter((p) => !p.left);
  const filtering = !!filter.kind || !!filter.level || !!filter.day;
  const shown = filtering ? current.filter((p) => todoCount([p], filter) > 0) : current;
  const shownWards = wardsOf(shown);
  const followUps = data.filter((p) => p.left && followUpInFilter(p, filter));
  // Soonest first.
  const mopd = (filtering ? followUps : data).filter(forMopd).sort((a, b) => (a.left?.followUp?.on ?? "").localeCompare(b.left?.followUp?.on ?? ""));
  // Only once some work is for a student, intern, …
  const hasLevels = !!filter.level || data.some((p) => p.work.some((w) => !w.doneAt && w.level));
  const filters = [{ kind: null, label: "All work", icon: "" }, ...WORK_KINDS];

  /** For a patient's card, on the board and opened. */
  const cardProps = (p: Patient) => ({
    list,
    patient: p,
    members: members ?? [],
    filter,
    onSticker: () => setStickerOf(p),
    onPictures: () => setPicturesOf(p.id),
    onTeam: () => setTeamOf(p),
    onMove: firms.length > 0 ? () => setMoving(p) : undefined,
  });
  const onBoardProps = (p: Patient) => ({ onEdit: () => setForm({ patient: p }), onLeave: (how: LeftHow) => setLeaving({ patient: p, how }) });

  const columnProps = (column: string) => ({
    id: column,
    minimised: isMinimised(column),
    onMinimise: (value: boolean) => {
      setJustAdded(null);
      minimise([column], value);
    },
  });
  const nameCard = (p: Patient) => <NameCard key={p.id} patient={p} onOpen={() => setOpenId(p.id)} />;
  const wardColumns = shownWards.map((ward) => WARD + ward);
  const allMinimised = wardColumns.every(isMinimised);

  /** column: a ward (`ward:` and its name), "mopd", or how they left. */
  const drop = (id: string, column: string, before: string | null) => {
    const moved = data.find((p) => p.id === id);
    if (!moved) return;
    const ward = column.startsWith(WARD) ? column.slice(WARD.length) : null;
    if (ward !== null) {
      if (moved.left || moved.ward !== ward) movePatient(list, id, ward);
      placePatient(list, id, before, shown.filter((p) => p.ward === ward), data);
    } else if (column === "mopd") {
      setLeaving({ patient: moved, how: "discharged", followUp: "mopd" });
    } else {
      setLeaving({ patient: moved, how: column as LeftHow });
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setForm({})} className="rounded-md bg-teal-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-teal-700">
          ＋ Add patient
        </button>
        <button type="button" onClick={() => setScanning(true)} className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          📷 Scan list
        </button>
        <button type="button" onClick={() => setShowDeleted(true)} className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800">
          🗑️ Deleted items
        </button>
        {wardColumns.length > 1 && (
          <button
            type="button"
            onClick={() => {
              setJustAdded(null);
              minimise(wardColumns, !allMinimised);
            }}
            className="rounded-md border border-zinc-300 px-3 py-2 text-sm font-medium hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-800"
          >
            {allMinimised ? "Expand all wards" : "Minimise all wards"}
          </button>
        )}
      </div>

      {(current.length > 0 || filtering || data.some(openFollowUp)) && (
        <div className="space-y-2">
          <div role="group" aria-label="Kind of work" className="flex flex-wrap gap-1.5">
            {filters.map((f) => (
              <FilterChip
                key={f.label}
                label={`${f.icon} ${f.label}`}
                count={todoCount(data, { ...filter, kind: f.kind })}
                active={filter.kind === f.kind}
                onClick={() => setFilter({ ...filter, kind: f.kind })}
              />
            ))}
          </div>
          {hasLevels && (
            <div role="group" aria-label="Who it's for" className="flex flex-wrap gap-1.5">
              {[{ level: null, label: "Everyone's" }, ...LEVELS].map((l) => (
                <FilterChip
                  key={l.label}
                  label={l.label}
                  count={todoCount(data, { ...filter, level: l.level })}
                  active={filter.level === l.level}
                  onClick={() => setFilter({ ...filter, level: l.level })}
                />
              ))}
            </div>
          )}
          <div role="group" aria-label="Day" className="flex flex-wrap gap-1.5">
            {DAYS.map((d) => (
              <FilterChip
                key={d.label}
                label={d.label}
                count={todoCount(data, { ...filter, day: d.day })}
                active={filter.day === d.day}
                onClick={() => setFilter({ ...filter, day: d.day })}
              />
            ))}
          </div>
        </div>
      )}

      {shown.length === 0 && !(filtering && followUps.length > 0) && (
        <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          {data.length === 0
            ? "No patients yet. Add one, with the ward they're in, and then the work to do for them."
            : current.length === 0
              ? "No patients on the wards."
              : "Nothing left to do here."}
        </p>
      )}

      {/* A column per ward, then who still has to come to MOPD, and discharged and demised patients (under a filter, only the discharged ones to follow up). */}
      <DragCards
        layout={layout}
        nameOf={(id) => {
          const p = data.find((d) => d.id === id);
          return p ? patientName(p) : "";
        }}
        onDrop={drop}
      >
        {shownWards.map((ward) => {
          const patients = shown.filter((p) => p.ward === ward);
          return (
            <Column
              key={ward}
              {...columnProps(WARD + ward)}
              label={ward}
              note={`${patients.length} ${patients.length === 1 ? "patient" : "patients"} · ${todoCount(patients, filter)} to do`}
            >
              {/* Whom you've just added is shown in full, to add their work. */}
              {patients.map((p) =>
                isMinimised(WARD + ward) && p.id !== justAdded ? (
                  nameCard(p)
                ) : (
                  <PatientCard key={p.id} {...cardProps(p)} {...onBoardProps(p)} startAdding={p.id === justAdded} onOpen={() => setOpenId(p.id)} />
                ),
              )}
            </Column>
          );
        })}
        {data.length > 0 && (!filtering || mopd.length > 0) && (
          <Column
            {...columnProps("mopd")}
            label="MOPD"
            note={`${mopd.length} to follow up`}
          >
            {mopd.map((p) =>
              isMinimised("mopd") ? (
                nameCard(p)
              ) : (
                <LeftCard key={p.id} {...cardProps(p)} onChange={() => setLeaving({ patient: p, how: "discharged" })} onOpen={() => setOpenId(p.id)} />
              ),
            )}
          </Column>
        )}
        {data.length > 0 &&
          LEFT_KINDS.map(({ how, label }) => {
            const patients = (filtering ? followUps : data)
              .filter((p) => p.left?.how === how)
              .sort((a, b) => Number(followUpDue(b)) - Number(followUpDue(a)) || b.left!.on.localeCompare(a.left!.on) || b.createdAt.localeCompare(a.createdAt));
            if (filtering && patients.length === 0) return null;
            return (
              <Column
                key={how}
                {...columnProps(how)}
                label={label}
                note={`${patients.length} ${patients.length === 1 ? "patient" : "patients"}${filtering ? ` · ${todoCount(patients, filter)} to do` : ""}`}
              >
                {patients.map((p) =>
                  isMinimised(how) ? nameCard(p) : <LeftCard key={p.id} {...cardProps(p)} onChange={() => setLeaving({ patient: p, how })} onOpen={() => setOpenId(p.id)} />,
                )}
              </Column>
            );
          })}
      </DragCards>

      {/* Before the other dialogs, which open over it. */}
      {opened && (
        <Modal key={opened.id} title={patientName(opened)} onClose={() => setOpenId(null)}>
          {opened.left ? (
            <LeftCard {...cardProps(opened)} onChange={() => setLeaving({ patient: opened, how: opened.left!.how })} />
          ) : (
            <PatientCard {...cardProps(opened)} {...onBoardProps(opened)} startAdding={false} />
          )}
        </Modal>
      )}
      {showDeleted && (
        <DeletedItems
          rows={[
            ...all.flatMap((p) =>
              p.deleted
                ? [{ id: p.id, text: patientName(p), detail: ["Patient, with their ward work and pictures", p.folderNumber, p.ward].filter(Boolean).join(" · "), deleted: p.deleted, onRestore: () => setPatientDeleted(list, p.id, false) }]
                : [],
            ),
            ...data.flatMap((p) =>
              p.deletedWork.flatMap((w) =>
                w.deleted
                  ? [{ id: w.id, text: `${WORK_KINDS.find((k) => k.kind === w.kind)?.icon ?? ""} ${w.text}`.trim(), detail: `${patientName(p)} · ${p.ward}`, deleted: w.deleted, onRestore: () => setWorkDeleted(list, p.id, w.id, false) }]
                  : [],
              ),
            ),
          ]}
          onClose={() => setShowDeleted(false)}
        />
      )}

      {form && (
        <PatientForm
          list={list}
          patient={form.patient}
          wards={rankWards(wardNames ?? [], data)}
          onClose={() => setForm(null)}
          onAdded={(id) => {
            setJustAdded(id);
            setFilter(NO_FILTER);
          }}
        />
      )}
      {scanning && (
        <ScanDialog
          list={list}
          patients={all}
          firms={firms}
          wards={rankWards(wardNames ?? [], data)}
          onClose={() => setScanning(false)}
          onAdded={() => {
            setFilter(NO_FILTER);
            setScanning(false);
          }}
        />
      )}
      {teamOf && <TeamDialog patient={teamOf} list={list} patients={data} onClose={() => setTeamOf(null)} />}
      {moving && <MoveDialog patient={moving} list={list} firms={firms} onClose={() => setMoving(null)} />}
      {leaving && <LeaveDialog patient={leaving.patient} how={leaving.how} followUp={leaving.followUp} list={list} onClose={() => setLeaving(null)} />}
      {pictured && <PicturesDialog list={list} patient={pictured} onClose={() => setPicturesOf(null)} />}
      {stickerOf && (
        <Modal title={patientName(stickerOf)} onClose={() => setStickerOf(null)}>
          <StickerImage list={list} patientId={stickerOf.id} className="w-full rounded-md" />
        </Modal>
      )}
    </div>
  );
}

/** The key of a ward's column starts with this. */
const WARD = "ward:";

/** A column of the board, which patients can be dragged to, and in a ward also up and down. */
function Column({
  id,
  label,
  note,
  minimised,
  onMinimise,
  children,
}: {
  id: string;
  label: string;
  note: string;
  /** Shows only the patients' names. */
  minimised: boolean;
  onMinimise: (value: boolean) => void;
  children: ReactNode;
}) {
  const over = useIsOver(id);
  const { wards: layout } = useAppearance();
  return (
    <section
      aria-label={label}
      data-column={id}
      data-arrange={id.startsWith(WARD) ? "" : undefined}
      className={`rounded-xl bg-zinc-100 p-3 ${COLUMN[layout]} dark:bg-zinc-900/60 ${over ? "ring-2 ring-teal-500" : ""}`}
    >
      <div className="mb-2 flex items-start justify-between gap-2 px-1">
        <div className="min-w-0">
          <h2 className="font-semibold break-words">{label}</h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">{note}</p>
        </div>
        <button
          type="button"
          onClick={() => onMinimise(!minimised)}
          aria-label={`${minimised ? "Expand" : "Minimise"} ${label}`}
          className="shrink-0 rounded-md bg-white px-2 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700"
        >
          {minimised ? "Expand" : "Minimise"}
        </button>
      </div>
      <div className={minimised ? "space-y-1" : "space-y-2"}>{children}</div>
    </section>
  );
}

function FilterChip({ label, count, active, onClick }: { label: string; count: number; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`rounded-full border px-3 py-1 text-sm ${
        active
          ? "border-teal-600 bg-teal-50 font-medium text-teal-900 dark:border-teal-400 dark:bg-teal-950 dark:text-teal-100"
          : "border-zinc-300 text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800"
      }`}
    >
      {label} <span className="tabular-nums opacity-70">{count}</span>
    </button>
  );
}
