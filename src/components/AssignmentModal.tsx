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
      setError("Matière et titre requis.");
      return;
    }

    const parsedGrade = gradeTarget.trim() ? Number(gradeTarget.trim().replace(",", ".")) : null;
    if (parsedGrade !== null && (Number.isNaN(parsedGrade) || parsedGrade < 0 || parsedGrade > 20)) {
      setError("Note entre 0 et 20.");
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/20 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "Modifier le devoir" : "Nouveau devoir"}
    >
      <div
        className="w-full max-h-[92vh] overflow-y-auto rounded-t-lg border border-[#EAEAEA] bg-[#FFFFFF] sm:max-w-md sm:rounded-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F0F0F0] px-5 py-3.5">
          <h2 className="text-[14px] font-medium text-[#111111]">
            {isEditing ? "Modifier le devoir" : "Nouveau devoir"}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-[#999999] transition-colors duration-150 hover:text-[#111111]"
            aria-label="Fermer"
          >
            <XIcon size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-5 py-4">
          <div className="grid grid-cols-3 gap-2.5">
            <div className="col-span-2">
              <label htmlFor="assign-course" className="block text-[12px] text-[#666666]">
                Matière
              </label>
              <input
                id="assign-course"
                type="text"
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                placeholder="Probabilités"
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
                autoFocus
                required
              />
            </div>

            <div>
              <label htmlFor="assign-grade" className="block text-[12px] text-[#666666]">
                Objectif / 20
              </label>
              <input
                id="assign-grade"
                type="text"
                inputMode="decimal"
                value={gradeTarget}
                onChange={(e) => setGradeTarget(e.target.value)}
                placeholder="15"
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] tabular-nums text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="assign-title" className="block text-[12px] text-[#666666]">
              Titre
            </label>
            <input
              id="assign-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="TD 5 — Lois continues"
              className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="assign-date" className="block text-[12px] text-[#666666]">
                Date
              </label>
              <input
                id="assign-date"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="assign-time" className="block text-[12px] text-[#666666]">
                Heure
              </label>
              <input
                id="assign-time"
                type="time"
                value={dueTime}
                onChange={(e) => setDueTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <span className="block text-[12px] text-[#666666]">Statut</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {ASSIGNMENT_STATUS_VALUES.map((s) => {
                const meta = ASSIGNMENT_STATUS_META[s];
                const active = status === s;
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setStatus(s)}
                    className={`rounded-md border px-2.5 py-1 text-[12px] transition-colors duration-150 ${
                      active
                        ? "border-[#18181B] bg-[#18181B] font-medium text-white"
                        : "border-[#EAEAEA] bg-white text-[#666666] hover:text-[#111111]"
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="assign-desc" className="block text-[12px] text-[#666666]">
              Notes
            </label>
            <textarea
              id="assign-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={2}
              className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] focus:border-[#18181B] focus:outline-none"
            />
          </div>

          {error && <p className="text-[12px] text-[#B91C1C]">{error}</p>}

          <div className="flex items-center justify-between gap-2 border-t border-[#F0F0F0] pt-4">
            {isEditing ? (
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting || submitting}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#B91C1C] disabled:opacity-50"
              >
                <TrashIcon size={13} />
                {deleting ? "Suppression…" : "Supprimer"}
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-[#EAEAEA] px-3.5 py-1.5 text-[13px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={submitting || deleting}
                className="rounded-md bg-[#18181B] px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111] disabled:opacity-50"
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
