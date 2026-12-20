"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { DailyBlock, Task } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import { BLOCK_CATEGORY_META, BLOCK_CATEGORY_VALUES, DEFAULT_TIMEZONE, timeToMinutes, todayCalendar } from "@/lib/format";
import { TrashIcon, XIcon } from "@/components/icons";

const REMINDER_PRESETS = [
  { label: "—", value: null },
  { label: "10m", value: 10 },
  { label: "15m", value: 15 },
  { label: "30m", value: 30 },
  { label: "1h", value: 60 },
  { label: "2h", value: 120 },
] as const;

type BlockModalProps = {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
  /** Bloc existant à éditer (sinon création). */
  block?: DailyBlock | null;
  /** Valeurs initiales en mode création. */
  initialDate?: string;
  initialStartTime?: string;
  initialEndTime?: string;
  initialCategory?: DailyBlock["category"];
  initialTitle?: string;
  initialLinkedTaskId?: number | null;
  tasks?: Task[];
};

export function BlockModal(props: BlockModalProps) {
  if (!props.open) return null;
  const formKey = props.block
    ? `edit-${props.block.id}`
    : `new-${props.initialDate ?? ""}-${props.initialTitle ?? ""}-${props.initialLinkedTaskId ?? ""}`;
  return <BlockModalContent key={formKey} {...props} />;
}

function BlockModalContent({
  onClose,
  onSaved,
  block,
  initialDate,
  initialStartTime = "09:00",
  initialEndTime = "10:00",
  initialCategory = "appointment",
  initialTitle = "",
  initialLinkedTaskId = null,
  tasks = [],
}: BlockModalProps) {
  const isEditing = Boolean(block);

  const [title, setTitle] = useState(block?.title ?? initialTitle);
  const [date, setDate] = useState(block?.date ?? initialDate ?? todayCalendar(DEFAULT_TIMEZONE));
  const [startTime, setStartTime] = useState(block?.startTime ?? initialStartTime);
  const [endTime, setEndTime] = useState(block?.endTime ?? initialEndTime);
  const [category, setCategory] = useState<DailyBlock["category"]>(block?.category ?? initialCategory);
  const [location, setLocation] = useState(block?.location ?? "");
  const [reminderMinutes, setReminderMinutes] = useState<number | null>(
    block?.reminderMinutesBefore ?? null,
  );
  const [customReminder, setCustomReminder] = useState(
    block?.reminderMinutesBefore &&
      !REMINDER_PRESETS.some((p) => p.value === block.reminderMinutesBefore)
      ? String(block.reminderMinutesBefore)
      : "",
  );
  const [linkedTaskId, setLinkedTaskId] = useState<number | null>(
    block?.linkedTaskId ?? initialLinkedTaskId,
  );
  const [completed, setCompleted] = useState(block?.completed ?? false);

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

    if (!title.trim()) {
      setError("Titre requis.");
      return;
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setError("Fin après début.");
      return;
    }

    const effectiveReminder = customReminder.trim()
      ? Number(customReminder.trim())
      : reminderMinutes;

    if (
      effectiveReminder !== null &&
      (!Number.isInteger(effectiveReminder) || effectiveReminder < 1 || effectiveReminder > 1440)
    ) {
      setError("Rappel : 1 à 1440 min.");
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim(),
        date,
        startTime,
        endTime,
        category,
        location: location.trim() ? location.trim() : null,
        reminderMinutesBefore: effectiveReminder,
        linkedTaskId,
        completed,
      };
      if (block) {
        await api.patchBlock(block.id, payload);
      } else {
        await api.createBlock(payload);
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
    if (!block) return;
    setDeleting(true);
    setError(null);
    try {
      await api.deleteBlock(block.id);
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
      aria-label={isEditing ? "Modifier le bloc" : "Nouveau bloc"}
    >
      <div
        className="w-full max-h-[92vh] overflow-y-auto rounded-t-lg border border-[#EAEAEA] bg-[#FFFFFF] sm:max-w-md sm:rounded-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[#F0F0F0] px-5 py-3.5">
          <div className="flex items-center gap-2">
            <h2 className="text-[14px] font-medium text-[#111111]">
              {isEditing ? "Modifier" : "Nouveau créneau"}
            </h2>
            {block?.externalUid && (
              <span className="text-[11px] text-[#999999]">· Hyperplanning</span>
            )}
          </div>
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
          <div>
            <label htmlFor="block-title" className="block text-[12px] text-[#666666]">
              Titre
            </label>
            <input
              id="block-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Cours, rendez-vous…"
              className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="block-date" className="block text-[12px] text-[#666666]">
                Date
              </label>
              <input
                id="block-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="block-start" className="block text-[12px] text-[#666666]">
                Début
              </label>
              <input
                id="block-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="block-end" className="block text-[12px] text-[#666666]">
                Fin
              </label>
              <input
                id="block-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[12px] tabular-nums text-[#111111] focus:border-[#18181B] focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <span className="block text-[12px] text-[#666666]">Catégorie</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {BLOCK_CATEGORY_VALUES.map((cat) => {
                const meta = BLOCK_CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-[12px] transition-colors duration-150 ${
                      active
                        ? "border-[#18181B] bg-[#18181B] font-medium text-white"
                        : "border-[#EAEAEA] bg-white text-[#666666] hover:text-[#111111]"
                    }`}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${active ? "bg-white" : meta.dot}`}
                    />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="block-location" className="block text-[12px] text-[#666666]">
              Lieu
            </label>
            <input
              id="block-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="S108, Amphi B…"
              className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-[12px] text-[#666666]">Rappel</span>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
              {REMINDER_PRESETS.map((preset) => {
                const active = !customReminder.trim() && reminderMinutes === preset.value;
                return (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setReminderMinutes(preset.value);
                      setCustomReminder("");
                    }}
                    className={`rounded-md border px-2.5 py-1 text-[12px] tabular-nums transition-colors duration-150 ${
                      active
                        ? "border-[#18181B] bg-[#18181B] font-medium text-white"
                        : "border-[#EAEAEA] bg-white text-[#666666] hover:text-[#111111]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <input
                type="number"
                min={1}
                max={1440}
                value={customReminder}
                onChange={(e) => setCustomReminder(e.target.value)}
                placeholder="min"
                className="w-20 rounded-md border border-[#EAEAEA] bg-white px-2.5 py-1 text-[12px] tabular-nums text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
              />
            </div>
          </div>

          {tasks.length > 0 && (
            <div>
              <label htmlFor="block-task" className="block text-[12px] text-[#666666]">
                Tâche liée
              </label>
              <select
                id="block-task"
                value={linkedTaskId ?? ""}
                onChange={(e) => setLinkedTaskId(e.target.value ? Number(e.target.value) : null)}
                className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-2.5 py-2 text-[13px] text-[#111111] focus:border-[#18181B] focus:outline-none"
              >
                <option value="">Aucune</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isEditing && (
            <label className="flex cursor-pointer items-center gap-2 pt-0.5 text-[13px] text-[#666666]">
              <input
                type="checkbox"
                checked={completed}
                onChange={(e) => setCompleted(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[#EAEAEA] accent-[#18181B]"
              />
              Fait
            </label>
          )}

          {error && (
            <p className="text-[12px] text-[#B91C1C]">{error}</p>
          )}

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
