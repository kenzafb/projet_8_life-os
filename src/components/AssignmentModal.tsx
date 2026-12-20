"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Assignment } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import {
  ASSIGNMENT_STATUS_META,
  ASSIGNMENT_STATUS_VALUES,
  DEFAULT_TIMEZONE,
  formatInstantDateKey,
  formatInstantTime,
  todayCalendar,
} from "@/lib/format";
import { zonedToUtcIso } from "@/lib/time";
import { TrashIcon, XIcon } from "@/components/icons";

type AssignmentModalProps = {
  open: boolean;
  assignment?: Assignment | null;
  onClose: () => void;
  onSaved: () => void;
};

export function AssignmentModal(props: AssignmentModalProps) {
  if (!props.open) return null;
  const key = props.assignment ? `edit-${props.assignment.id}` : "new-assignment";
  return <AssignmentModalContent key={key} {...props} />;
}

function AssignmentModalContent({ assignment, onClose, onSaved }: AssignmentModalProps) {
  const isEditing = Boolean(assignment);

  const [courseName, setCourseName] = useState(assignment?.courseName ?? "");
  const [title, setTitle] = useState(assignment?.title ?? "");
  const [description, setDescription] = useState(assignment?.description ?? "");
  const [dueDate, setDueDate] = useState(
    assignment
      ? formatInstantDateKey(assignment.deadline, DEFAULT_TIMEZONE)
      : todayCalendar(DEFAULT_TIMEZONE),
  );
  const [dueTime, setDueTime] = useState(
    assignment ? formatInstantTime(assignment.deadline, DEFAULT_TIMEZONE) : "23:59",
  );
  const [status, setStatus] = useState<Assignment["status"]>(assignment?.status ?? "pending");
  const [gradeTarget, setGradeTarget] = useState(
    assignment && assignment.gradeTarget !== null ? String(assignment.gradeTarget) : "",
  );
  const [submitting, setSubmitting] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!courseName.trim() || !title.trim()) {
      setError("La matière et le titre sont obligatoires.");
      return;
    }

    const parsedGrade = gradeTarget.trim() ? Number(gradeTarget.trim().replace(",", ".")) : null;
    if (parsedGrade !== null && (Number.isNaN(parsedGrade) || parsedGrade < 0 || parsedGrade > 20)) {
      setError("La note visée doit être comprise entre 0 et 20.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        courseName: courseName.trim(),
        title: title.trim(),
        description: description.trim() || null,
        deadline: zonedToUtcIso(dueDate, dueTime, DEFAULT_TIMEZONE),
        status,
        gradeTarget: parsedGrade,
      };
      if (assignment) {
        await api.patchAssignment(assignment.id, payload);
      } else {
        await api.createAssignment(payload);
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Enregistrement impossible.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!assignment) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteAssignment(assignment.id);
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Suppression impossible.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-900/25 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "Modifier le devoir" : "Nouveau devoir"}
    >
      <div
        className="w-full max-h-[92vh] overflow-y-auto rounded-t-2xl border border-zinc-200 bg-white shadow-xl sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <h2 className="text-base font-semibold tracking-tight text-zinc-900">
            {isEditing ? "Modifier le devoir" : "Nouveau devoir"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            aria-label="Fermer"
          >
            <XIcon size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="assign-course" className="block text-xs font-medium text-zinc-600">
                Matière
              </label>
              <input
                id="assign-course"
                type="text"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="Ex. Probabilités, Réseaux…"
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                autoFocus
                required
              />
            </div>

            <div>
              <label htmlFor="assign-grade" className="block text-xs font-medium text-zinc-600">
                Note visée / 20 <span className="font-normal text-zinc-400">(facultatif)</span>
              </label>
              <input
                id="assign-grade"
                type="text"
                inputMode="decimal"
                value={gradeTarget}
                onChange={(e) => setGradeTarget(e.target.value)}
                placeholder="Ex. 15"
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm tabular-nums text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="assign-title" className="block text-xs font-medium text-zinc-600">
              Titre
            </label>
            <input
              id="assign-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. TD 5 — Lois continues"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="assign-date" className="block text-xs font-medium text-zinc-600">
                Échéance (date)
              </label>
              <input
                id="assign-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="assign-time" className="block text-xs font-medium text-zinc-600">
                Heure
              </label>
              <input
                id="assign-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-600">Statut</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ASSIGNMENT_STATUS_VALUES.map((s) => {
                const meta = ASSIGNMENT_STATUS_META[s];
                const active = status === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`rounded-full border px-3 py-1.5 text-xs transition-colors ${
                      active
                        ? `${meta.badge} font-medium ring-1 ring-inset ring-black/10`
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="assign-desc" className="block text-xs font-medium text-zinc-600">
              Notes / consignes <span className="font-normal text-zinc-400">(facultatif)</span>
            </label>
            <textarea
              id="assign-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Exercices à rédiger, consignes du professeur…"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
            />
          </div>

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-between gap-2 border-t border-zinc-100 pt-4">
            {isEditing ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || submitting}
                className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                <TrashIcon size={14} />
                {deleting ? "Suppression…" : "Supprimer"}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-zinc-200 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting || deleting}
                className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
              >
                {submitting ? "Enregistrement…" : isEditing ? "Enregistrer" : "Ajouter"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
