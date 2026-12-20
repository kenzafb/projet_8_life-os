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
import { XIcon } from "@/components/icons";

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
      setError("Fin après début.");
      return;
    }

    const parsedReminder = reminderMinutes.trim() ? Number(reminderMinutes.trim()) : null;
    if (
      parsedReminder !== null &&
      (!Number.isInteger(parsedReminder) || parsedReminder < 1 || parsedReminder > 1440)
    ) {
      setError("Rappel : 1 à 1440 min.");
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

      onPlanned(`Planifié le ${date} · ${startTime}–${endTime}`);
      onClose();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Planification impossible.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/20 p-0 sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Planifier"
    >
      <div
        className="w-full rounded-t-lg border border-[#EAEAEA] bg-[#FFFFFF] sm:max-w-md sm:rounded-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F0F0F0] px-5 py-3.5">
          <h2 className="text-[14px] font-medium text-[#111111]">Planifier</h2>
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
          <div className="border-b border-[#F0F0F0] pb-3">
            <p className="text-[12px] text-[#999999]">{assignment.courseName}</p>
            <p className="mt-0.5 text-[14px] font-medium text-[#111111]">{assignment.title}</p>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="plan-date" className="block text-[12px] text-[#666666]">
                Date
              </label>
              <input
                id="plan-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="plan-start" className="block text-[12px] text-[#666666]">
                Début
              </label>
              <input
                id="plan-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="plan-end" className="block text-[12px] text-[#666666]">
                Fin
              </label>
              <input
                id="plan-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label htmlFor="plan-cat" className="block text-[12px] text-[#666666]">
                Type
              </label>
              <select
                id="plan-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as DailyBlock["category"])}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[13px] text-[#111111] focus:border-[#18181B] focus:outline-none"
              >
                <option value="study">Étude</option>
                <option value="task">Tâche</option>
              </select>
            </div>
            <div>
              <label htmlFor="plan-reminder" className="block text-[12px] text-[#666666]">
                Rappel (min)
              </label>
              <input
                id="plan-reminder"
                type="number"
                min={1}
                max={1440}
                value={reminderMinutes}
                onChange={(e) => setReminderMinutes(e.target.value)}
                placeholder="—"
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[13px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="plan-location" className="block text-[12px] text-[#666666]">
              Lieu
            </label>
            <input
              id="plan-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Bibliothèque, Bureau…"
              className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
            />
          </div>

          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[#666666]">
            <input
              type="checkbox"
              checked={createLinkedTask}
              onChange={(e) => setCreateLinkedTask(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[#EAEAEA] accent-[#18181B]"
            />
            Créer la tâche liée
          </label>

          {error && <p className="text-[12px] text-[#B91C1C]">{error}</p>}

          <div className="flex items-center justify-end gap-2 border-t border-[#F0F0F0] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-[#EAEAEA] px-3.5 py-1.5 text-[13px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
            >
              Annuler
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-md bg-[#18181B] px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111] disabled:opacity-50"
            >
              {submitting ? "Enregistrement…" : "Planifier"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
