"use client";

import { useEffect, useState, type FormEvent } from "react";
import type { DailyBlock, Task } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import { BLOCK_CATEGORY_META, BLOCK_CATEGORY_VALUES, DEFAULT_TIMEZONE, timeToMinutes, todayCalendar } from "@/lib/format";
import { InfoIcon, TrashIcon, XIcon } from "@/components/icons";

const REMINDER_PRESETS = [
  { label: "Aucun", value: null },
  { label: "10 min", value: 10 },
  { label: "15 min", value: 15 },
  { label: "30 min", value: 30 },
  { label: "1 h", value: 60 },
  { label: "2 h", value: 120 },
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
      setError("Ajoutez un titre pour ce créneau.");
      return;
    }
    if (timeToMinutes(endTime) <= timeToMinutes(startTime)) {
      setError("L'heure de fin doit être après l'heure de début.");
      return;
    }

    const effectiveReminder = customReminder.trim()
      ? Number(customReminder.trim())
      : reminderMinutes;

    if (
      effectiveReminder !== null &&
      (!Number.isInteger(effectiveReminder) || effectiveReminder < 1 || effectiveReminder > 1440)
    ) {
      setError("Le rappel doit être compris entre 1 et 1440 minutes.");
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
      setError(err instanceof ApiClientError ? err.message : "Impossible d'enregistrer ce bloc.");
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
      className="fixed inset-0 z-50 flex items-end justify-center bg-zinc-900/25 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isEditing ? "Modifier le bloc" : "Nouveau bloc"}
    >
      <div
        className="w-full max-h-[92vh] overflow-y-auto rounded-t-2xl border border-zinc-200 bg-white shadow-xl sm:max-w-lg sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-4">
          <h2 className="text-base font-semibold tracking-tight text-zinc-900">
            {isEditing ? "Modifier le créneau" : "Nouveau créneau"}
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
          {block?.externalUid && (
            <div className="flex items-start gap-2.5 rounded-xl border border-sky-200/80 bg-sky-50/60 px-3.5 py-2.5 text-xs text-sky-900">
              <InfoIcon size={15} className="mt-0.5 shrink-0 text-sky-600" />
              <p className="leading-relaxed">
                Cours importé d&apos;Hyperplanning. Le titre, la date, les horaires et la salle seront
                mis à jour à la prochaine synchro ; le statut fait, le rappel et la tâche liée sont
                conservés.
              </p>
            </div>
          )}

          <div>
            <label htmlFor="block-title" className="block text-xs font-medium text-zinc-600">
              Titre
            </label>
            <input
              id="block-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. Rendez-vous dentiste, Révisions Maths…"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
              autoFocus
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="sm:col-span-1">
              <label htmlFor="block-date" className="block text-xs font-medium text-zinc-600">
                Date
              </label>
              <input
                id="block-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="block-start" className="block text-xs font-medium text-zinc-600">
                Début
              </label>
              <input
                id="block-start"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
            <div>
              <label htmlFor="block-end" className="block text-xs font-medium text-zinc-600">
                Fin
              </label>
              <input
                id="block-end"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm tabular-nums text-zinc-900 focus:border-zinc-400 focus:outline-none"
                required
              />
            </div>
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-600">Catégorie</span>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {BLOCK_CATEGORY_VALUES.map((cat) => {
                const meta = BLOCK_CATEGORY_META[cat];
                const active = category === cat;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategory(cat)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors ${
                      active
                        ? `${meta.bg} ${meta.border} ${meta.text} font-medium`
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label htmlFor="block-location" className="block text-xs font-medium text-zinc-600">
              Salle ou lieu <span className="font-normal text-zinc-400">(facultatif)</span>
            </label>
            <input
              id="block-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Ex. Amphi B, Salle 204, Visio"
              className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-medium text-zinc-600">Rappel avant le début</span>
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
                    className={`rounded-full border px-2.5 py-1 text-xs transition-colors ${
                      active
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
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
                placeholder="Autre (min)"
                className="w-28 rounded-full border border-zinc-200 bg-white px-3 py-1 text-xs tabular-nums text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
              />
            </div>
          </div>

          {tasks.length > 0 && (
            <div>
              <label htmlFor="block-task" className="block text-xs font-medium text-zinc-600">
                Tâche liée <span className="font-normal text-zinc-400">(facultatif)</span>
              </label>
              <select
                id="block-task"
                value={linkedTaskId ?? ""}
                onChange={(e) => setLinkedTaskId(e.target.value ? Number(e.target.value) : null)}
                className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-zinc-400 focus:outline-none"
              >
                <option value="">Aucune tâche liée</option>
                {tasks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {isEditing && (
            <label className="flex cursor-pointer items-center gap-2.5 pt-1 text-sm text-zinc-700">
              <input
                type="checkbox"
                checked={completed}
                onChange={(e) => setCompleted(e.target.checked)}
                className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
              />
              Marquer ce créneau comme fait
            </label>
          )}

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
