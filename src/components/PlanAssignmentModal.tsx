"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { Assignment, DailyBlock } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import {
  addDaysCalendar,
  DEFAULT_TIMEZONE,
  formatInstantDateKey,
  timeToMinutes,
  todayCalendar,
} from "@/lib/format";
import { CalendarPlusIcon, XIcon } from "@/components/icons";

type PlanAssignmentModalProps = {
  assignment: Assignment | null;
  onClose: () => void;
  onPlanned: (message: string) => void;
};

export function PlanAssignmentModal(props: PlanAssignmentModalProps) {
  if (!props.assignment) return null;
  return <PlanAssignmentModalContent key={props.assignment.id} {...props} assignment={props.assignment} />;
}

function PlanAssignmentModalContent({
  assignment,
  onClose,
  onPlanned,
}: {
  assignment: Assignment;
  onClose: () => void;
  onPlanned: (message: string) => void;
}) {
  const today = todayCalendar(DEFAULT_TIMEZONE);
  const dueDay = formatInstantDateKey(assignment.deadline, DEFAULT_TIMEZONE);
  const suggested =
    dueDay <= today
      ? today
      : dueDay === addDaysCalendar(today, 1)
        ? today
        : addDaysCalendar(today, 1);

  const [date, setDate] = useState(suggested);
  const [startTime, setStartTime] = useState("14:00");
  const [endTime, setEndTime] = useState("15:30");
  const [category, setCategory] = useState<DailyBlock["category"]>("study");
  const [location, setLocation] = useState("");
  const [reminderMinutes, setReminderMinutes] = useState<string>("15");
  const [createLinkedTask, setCreateLinkedTask] = useState(true);
  const [submitting, setSubmitting] = useState(false);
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
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setError("L'heure de fin doit être après l'heure de début.");
      return;
    }

    const parsedReminder = reminderMinutes.trim() ? Number(reminderMinutes.trim()) : null;
    if (
      parsedReminder !== null &&
      (!Number.isInteger(parsedReminder) || parsedReminder < 1 || parsedReminder > 1440)
    ) {
      setError("Le rappel doit être compris entre 1 et 1440 minutes.");
      return;
    }

    setSubmitting(true);
    try {
      let linkedTaskId: number | null = null;
      const blockTitle = `${assignment.courseName} — ${assignment.title}`.slice(0, 200);

      if (createLinkedTask) {
        const dueDate = formatInstantDateKey(assignment.deadline, DEFAULT_TIMEZONE);
        const duration = timeToMinutes(endTime) - timeToMinutes(startTime);
        const task = await api.createTask({
          title: blockTitle,
          status: assignment.status === "in_progress" ? "doing" : "todo",
          priority: "high",
          dueDate,
          estimatedMinutes: duration > 0 ? duration : null,
        });
        linkedTaskId = task.id;
      }

      await api.createBlock({
        date,
        startTime,
        endTime,
        title: blockTitle,
        category,
        location: location.trim() || null,
        reminderMinutesBefore: parsedReminder,
        linkedTaskId,
      });

      onPlanned(`Créneau ajouté le ${date} de ${startTime} à ${endTime}.`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Impossible de planifier ce devoir.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-900/25 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Planifier dans l'agenda"
    >
      <div
        className="w-full rounded-t-2xl border border-zinc-200 bg-white shadow-xl sm:max-w-md sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <CalendarPlusIcon size={18} className="text-zinc-600" />
            <h2 className="text-base font-semibold tracking-tight text-zinc-900">
              Planifier dans l&apos;agenda
            </h2>
          </div>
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
          <div className="rounded-xl border border-zinc-100 bg-stone-50/70 px-3.5 py-2.5">
            <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
              {assignment.courseName}
            </p>
            <p className="mt-0.5 text-sm font-medium text-zinc-900">{assignment.title}</p>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div>
              <label htmlFor="plan-date" className="block text-xs font-medium text-zinc-600">
                Date
              </label>
              <input
                id="plan-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="plan-start" className="block text-xs font-medium text-zinc-600">
                Début
              </label>
              <input
                id="plan-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="plan-end" className="block text-xs font-medium text-zinc-600">
                Fin
              </label>
              <input
                id="plan-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="plan-cat" className="block text-xs font-medium text-zinc-600">
                Type de bloc
              </label>
              <select
                id="plan-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as DailyBlock["category"])}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
              >
                <option value="study">Étude</option>
                <option value="task">Tâche</option>
              </select>
            </div>
            <div>
              <label htmlFor="plan-reminder" className="block text-xs font-medium text-zinc-600">
                Rappel (min avant)
              </label>
              <input
                id="plan-reminder"
                type="number"
                min={1}
                max={1440}
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(e.target.value)}
                placeholder="Aucun"
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="plan-location" className="block text-xs font-medium text-zinc-600">
              Lieu <span className="font-normal text-zinc-400">(facultatif)</span>
            </label>
            <input
              id="plan-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ex. Bibliothèque, Bureau"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-zinc-100 bg-zinc-50/70 px-3 py-2.5 text-xs text-zinc-700">
            <input
              type="checkbox"
              checked={createLinkedTask}
              onChange={(e) => setCreateLinkedTask(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-zinc-300 accent-zinc-900"
            />
            <span>
              Créer aussi une tâche liée dans la To-do (permet de suivre et cocher le lien depuis
              l&apos;agenda).
            </span>
          </label>

          {error && (
            <p className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-700">
              {error}
            </p>
          )}

          <div className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-zinc-200 px-4 py-2 text-sm text-zinc-700 hover:bg-zinc-50"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800 disabled:opacity-50"
            >
              {submitting ? "Planification…" : "Créer le créneau"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
