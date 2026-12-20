"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { DailyBlock, Task } from "@/db/schema";
import type { DayBrief, TodayBrief } from "@/lib/brief";
import { api, ApiClientError } from "@/lib/api-client";
import {
  BLOCK_CATEGORY_META,
  blockDurationMinutes,
  formatCountdown,
  formatDateLong,
  formatDateShort,
  formatDuration,
  formatInstant,
  formatInstantTime,
  formatReminderLead,
} from "@/lib/format";
import {
  AlarmClockIcon,
  AlertCircleIcon,
  BellIcon,
  CheckIcon,
  ChevronRightIcon,
  LinkIcon,
  MapPinIcon,
  MinusIcon,
  PlusIcon,
  RefreshCwIcon,
} from "@/components/icons";
import { BlockModal } from "@/components/BlockModal";

const PREP_PRESETS = [30, 45, 60, 75, 90, 120] as const;

export function CockpitView() {
  const [brief, setBrief] = useState<TodayBrief | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wakeTab, setWakeTab] = useState<"today" | "tomorrow">("today");
  const [initializedTab, setInitializedTab] = useState(false);
  const [savingPrep, setSavingPrep] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);

  // Modal bloc (création / édition)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<DailyBlock | null>(null);
  const [modalInitialDate, setModalInitialDate] = useState<string | undefined>(undefined);
  const [busyBlockIds, setBusyBlockIds] = useState<Set<number>>(new Set());

  const loadData = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    try {
      const [briefData, tasksData] = await Promise.all([api.getTodayBrief(), api.getTasks()]);
      setError(null);
      setBrief(briefData);
      setTasks(tasksData);

      if (!initializedTab) {
        // Le soir (à partir de 17 h) ou si plus d'événement aujourd'hui, met en avant le réveil de demain.
        const currentHour = Number(
          new Intl.DateTimeFormat("fr-FR", {
            timeZone: briefData.timeZone,
            hour: "numeric",
            hourCycle: "h23",
          }).format(new Date(briefData.generatedAt)),
        );
        const preferTomorrow =
          currentHour >= 17 || (!briefData.today.firstEvent && Boolean(briefData.tomorrow.firstEvent));
        setWakeTab(preferTomorrow ? "tomorrow" : "today");
        setInitializedTab(true);
      }
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Impossible de charger le cockpit.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [initializedTab]);

  useEffect(() => {
    let active = true;
    Promise.all([api.getTodayBrief(), api.getTasks()])
      .then(([briefData, tasksData]) => {
        if (!active) return;
        setError(null);
        setBrief(briefData);
        setTasks(tasksData);
        const currentHour = Number(
          new Intl.DateTimeFormat("fr-FR", {
            timeZone: briefData.timeZone,
            hour: "numeric",
            hourCycle: "h23",
          }).format(new Date(briefData.generatedAt)),
        );
        const preferTomorrow =
          currentHour >= 17 || (!briefData.today.firstEvent && Boolean(briefData.tomorrow.firstEvent));
        setWakeTab(preferTomorrow ? "tomorrow" : "today");
        setInitializedTab(true);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiClientError ? err.message : "Impossible de charger le cockpit.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handlePrepChange = async (nextMinutes: number) => {
    const clamped = Math.max(0, Math.min(360, nextMinutes));
    if (!brief || clamped === brief.prepMinutesBeforeFirstEvent) return;
    setSavingPrep(true);
    setPrepError(null);
    try {
      await api.patchSettings({ prepMinutesBeforeFirstEvent: clamped });
      const updated = await api.getTodayBrief();
      setBrief(updated);
    } catch (err) {
      setPrepError(
        err instanceof ApiClientError ? err.message : "Impossible de mettre à jour le délai.",
      );
    } finally {
      setSavingPrep(false);
    }
  };

  const handleToggleCompleted = async (block: DailyBlock) => {
    setBusyBlockIds((prev) => new Set(prev).add(block.id));
    try {
      await api.patchBlock(block.id, { completed: !block.completed });
      const updated = await api.getTodayBrief();
      setBrief(updated);
    } catch {
      // ignore, refresh fallback
    } finally {
      setBusyBlockIds((prev) => {
        const next = new Set(prev);
        next.delete(block.id);
        return next;
      });
    }
  };

  const handleMarkAssignmentSubmitted = async (id: number) => {
    try {
      await api.patchAssignment(id, { status: "submitted" });
      const updated = await api.getTodayBrief();
      setBrief(updated);
    } catch {
      // ignore
    }
  };

  const openCreateModal = (date: string) => {
    setEditingBlock(null);
    setModalInitialDate(date);
    setModalOpen(true);
  };

  const openEditModal = (block: DailyBlock) => {
    setEditingBlock(block);
    setModalInitialDate(block.date);
    setModalOpen(true);
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-44 animate-pulse rounded-lg bg-zinc-200/70" />
        <div className="h-44 w-full animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-8">
            <div className="h-64 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
            <div className="h-48 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
          </div>
          <div className="space-y-4 lg:col-span-4">
            <div className="h-48 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
            <div className="h-40 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !brief) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center">
        <AlertCircleIcon size={22} className="mx-auto text-rose-500" />
        <p className="mt-2 text-sm font-medium text-zinc-900">{error ?? "Données indisponibles"}</p>
        <button
          type="button"
          onClick={() => loadData(false)}
          className="mt-4 rounded-xl bg-zinc-900 px-4 py-2 text-sm font-medium text-white hover:bg-zinc-800"
        >
          Réessayer
        </button>
      </div>
    );
  }

  const activeDay: DayBrief = wakeTab === "today" ? brief.today : brief.tomorrow;
  const otherTab: "today" | "tomorrow" = wakeTab === "today" ? "tomorrow" : "today";
  const otherDay: DayBrief = otherTab === "today" ? brief.today : brief.tomorrow;
  const firstEventMeta = activeDay.firstEvent
    ? BLOCK_CATEGORY_META[activeDay.firstEvent.category]
    : null;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-[26px]">
            Cockpit
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {formatDateLong(brief.today.date, brief.timeZone)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadData(true)}
            disabled={refreshing}
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200/90 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 disabled:opacity-50"
            aria-label="Actualiser"
            title="Actualiser"
          >
            <RefreshCwIcon size={15} className={refreshing ? "animate-spin" : ""} />
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(brief.today.date)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
          >
            <PlusIcon size={15} />
            <span className="hidden sm:inline">Ajouter</span>
          </button>
        </div>
      </div>

      {/* Carte Réveil (héro éditoriale claire) */}
      <section
        aria-label="Heure de réveil conseillée"
        className="overflow-hidden rounded-2xl border border-stone-200/90 bg-white shadow-[0_1px_2px_rgba(0,0,0,0.03)]"
      >
        <div className="flex flex-col gap-5 p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-stone-700">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                <AlarmClockIcon size={17} />
              </span>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-stone-500">
                  Réveil conseillé
                </p>
                <p className="text-xs text-stone-400">
                  {formatDateShort(activeDay.date, brief.timeZone)}
                </p>
              </div>
            </div>

            <div className="inline-flex rounded-xl border border-zinc-200/80 bg-zinc-50 p-0.5">
              {(["today", "tomorrow"] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setWakeTab(tab)}
                  className={`rounded-[10px] px-3 py-1.5 text-xs font-medium transition-all ${
                    wakeTab === tab
                      ? "bg-white text-zinc-900 shadow-xs"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  {tab === "today" ? "Aujourd'hui" : "Demain"}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
            <div>
              {activeDay.wakeUp && activeDay.firstEvent ? (
                <>
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-4xl font-semibold tracking-tight text-zinc-900 tabular-nums sm:text-5xl">
                      {activeDay.wakeUp.time}
                    </span>
                    {activeDay.wakeUp.date !== activeDay.date && (
                      <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                        veille
                      </span>
                    )}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-zinc-700">
                    <span className="text-zinc-500">1er événement :</span>
                    <button
                      type="button"
                      onClick={() => openEditModal(activeDay.firstEvent!)}
                      className="inline-flex flex-wrap items-center gap-1.5 rounded-lg bg-stone-50 px-2 py-0.5 text-left transition-colors hover:bg-stone-100"
                    >
                      {firstEventMeta && (
                        <span className={`h-1.5 w-1.5 rounded-full ${firstEventMeta.dot}`} />
                      )}
                      <span className="font-medium text-zinc-900 tabular-nums">
                        {activeDay.firstEvent.startTime}
                      </span>
                      <span className="text-zinc-700">{activeDay.firstEvent.title}</span>
                      {activeDay.firstEvent.location && (
                        <span className="inline-flex items-center gap-0.5 text-xs text-zinc-500">
                          <MapPinIcon size={11} />
                          {activeDay.firstEvent.location}
                        </span>
                      )}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-2xl font-medium tracking-tight text-zinc-800 sm:text-3xl">
                    Réveil libre
                  </p>
                  <p className="mt-1.5 text-sm text-zinc-500">
                    Aucun cours, rendez-vous, révision ou tâche prévu{" "}
                    {wakeTab === "today" ? "aujourd'hui" : "demain"}.
                  </p>
                </>
              )}
            </div>

            {/* Aperçu discret de l'autre jour */}
            <button
              type="button"
              onClick={() => setWakeTab(otherTab)}
              className="group flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-[#FAFAFA] px-3.5 py-2.5 text-left transition-colors hover:border-zinc-300 hover:bg-zinc-50 sm:min-w-[210px]"
            >
              <div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-zinc-400">
                  {otherTab === "today" ? "Aujourd'hui" : "Demain"}
                </p>
                <p className="mt-0.5 font-mono text-sm font-medium text-zinc-800 tabular-nums">
                  {otherDay.wakeUp ? `Réveil ${otherDay.wakeUp.time}` : "Réveil libre"}
                </p>
                {otherDay.firstEvent && (
                  <p className="truncate text-[11px] text-zinc-500 max-w-[160px]">
                    1er à {otherDay.firstEvent.startTime} · {otherDay.firstEvent.title}
                  </p>
                )}
              </div>
              <ChevronRightIcon
                size={15}
                className="shrink-0 text-zinc-300 transition-colors group-hover:text-zinc-600"
              />
            </button>
          </div>
        </div>

        {/* Barre de réglage rapide de la préparation */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 bg-stone-50/50 px-5 py-3 sm:px-6">
          <div className="flex items-center gap-2 text-xs text-zinc-600">
            <span>Préparation avant le 1er événement :</span>
            <span className="font-mono font-semibold text-zinc-900 tabular-nums">
              {formatDuration(brief.prepMinutesBeforeFirstEvent)}
            </span>
            {savingPrep && <span className="text-[11px] text-zinc-400">Enregistrement…</span>}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <div className="flex items-center gap-1 mr-1">
              <button
                type="button"
                onClick={() => handlePrepChange(brief.prepMinutesBeforeFirstEvent - 5)}
                disabled={savingPrep || brief.prepMinutesBeforeFirstEvent <= 0}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 disabled:opacity-40"
                aria-label="Retirer 5 minutes"
              >
                <MinusIcon size={13} />
              </button>
              <button
                type="button"
                onClick={() => handlePrepChange(brief.prepMinutesBeforeFirstEvent + 5)}
                disabled={savingPrep || brief.prepMinutesBeforeFirstEvent >= 360}
                className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50 disabled:opacity-40"
                aria-label="Ajouter 5 minutes"
              >
                <PlusIcon size={13} />
              </button>
            </div>

            {PREP_PRESETS.map((minutes) => {
              const active = brief.prepMinutesBeforeFirstEvent === minutes;
              return (
                <button
                  key={minutes}
                  type="button"
                  onClick={() => handlePrepChange(minutes)}
                  disabled={savingPrep}
                  className={`rounded-lg border px-2.5 py-1 text-xs tabular-nums transition-colors ${
                    active
                      ? "border-zinc-900 bg-zinc-900 font-medium text-white"
                      : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-100"
                  }`}
                >
                  {formatDuration(minutes)}
                </button>
              );
            })}
          </div>
          {prepError && <p className="w-full text-xs text-rose-600">{prepError}</p>}
        </div>
      </section>

      {/* Grille principale : Timelines + Encarts urgents / rappels */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-8">
          <DayTimelineCard
            title="Aujourd'hui"
            subtitle={formatDateShort(brief.today.date, brief.timeZone)}
            blocks={brief.today.blocks}
            assignmentsDueCount={brief.today.assignmentsDue.length}
            busyBlockIds={busyBlockIds}
            onToggleCompleted={handleToggleCompleted}
            onEditBlock={openEditModal}
            onAddBlock={() => openCreateModal(brief.today.date)}
          />

          <DayTimelineCard
            title="Demain"
            subtitle={formatDateShort(brief.tomorrow.date, brief.timeZone)}
            blocks={brief.tomorrow.blocks}
            assignmentsDueCount={brief.tomorrow.assignmentsDue.length}
            busyBlockIds={busyBlockIds}
            onToggleCompleted={handleToggleCompleted}
            onEditBlock={openEditModal}
            onAddBlock={() => openCreateModal(brief.tomorrow.date)}
          />
        </div>

        <div className="space-y-5 lg:col-span-4">
          {/* Devoirs urgents (< 72h / en retard) */}
          <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-zinc-900">Devoirs urgents</h2>
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-[11px] font-medium text-zinc-600 tabular-nums">
                  {brief.urgentAssignments.length}
                </span>
              </div>
              <Link
                href="/devoirs"
                className="text-xs text-zinc-500 transition-colors hover:text-zinc-900"
              >
                Tout voir
              </Link>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">Échéance &lt; 72 h ou en retard</p>

            {brief.urgentAssignments.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 px-3.5 py-4 text-center text-xs text-zinc-500">
                Rien d&apos;urgent pour les 3 prochains jours.
              </p>
            ) : (
              <ul className="mt-3.5 space-y-2.5">
                {brief.urgentAssignments.map((assignment) => (
                  <li
                    key={assignment.id}
                    className={`rounded-xl border p-3 ${
                      assignment.overdue
                        ? "border-rose-200/90 bg-rose-50/40"
                        : "border-zinc-200/70 bg-[#FAFAFA]/70"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-medium text-zinc-500">
                          {assignment.courseName}
                        </p>
                        <p className="mt-0.5 text-sm font-medium leading-snug text-zinc-900">
                          {assignment.title}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleMarkAssignmentSubmitted(assignment.id)}
                        className="mt-0.5 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-zinc-300 bg-white text-transparent transition-colors hover:border-emerald-500 hover:bg-emerald-50 hover:text-emerald-600"
                        title="Marquer comme rendu"
                        aria-label={`Marquer ${assignment.title} comme rendu`}
                      >
                        <CheckIcon size={12} />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="text-zinc-500">
                        {formatInstant(assignment.deadline, brief.timeZone)}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 font-medium tabular-nums ${
                          assignment.overdue
                            ? "bg-rose-100 text-rose-700"
                            : "bg-amber-100/80 text-amber-800"
                        }`}
                      >
                        {formatCountdown(assignment.deadline)}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Rappels à venir (< 24h) */}
          <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <BellIcon size={15} className="text-zinc-500" />
                <h2 className="text-sm font-semibold text-zinc-900">Rappels à venir</h2>
              </div>
              <Link
                href="/reglages"
                className="text-xs text-zinc-500 transition-colors hover:text-zinc-900"
              >
                Gérer
              </Link>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">Prochaines 24 heures</p>

            {brief.upcomingReminders.length === 0 ? (
              <p className="mt-4 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 px-3.5 py-4 text-center text-xs text-zinc-500">
                Aucun rappel programmé dans les 24 h.
              </p>
            ) : (
              <ul className="mt-3.5 space-y-2.5">
                {brief.upcomingReminders.map((reminder) => (
                  <li
                    key={reminder.block.id}
                    className={`rounded-xl border p-3 transition-colors ${
                      reminder.due
                        ? "border-amber-200 bg-amber-50/50"
                        : "border-zinc-200/70 bg-[#FAFAFA]/70"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openEditModal(reminder.block)}
                      className="w-full text-left"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                            reminder.due
                              ? "bg-amber-200/70 text-amber-900"
                              : "bg-zinc-200/60 text-zinc-700"
                          }`}
                        >
                          {reminder.due
                            ? "Rappel maintenant"
                            : `À ${formatInstantTime(reminder.remindAt, brief.timeZone)}`}
                        </span>
                        <span className="font-mono text-[11px] text-zinc-500 tabular-nums">
                          {reminder.block.startTime}
                        </span>
                      </div>
                      <p className="mt-1.5 text-sm font-medium text-zinc-900">
                        {reminder.block.title}
                      </p>
                      {reminder.block.location && (
                        <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-zinc-500">
                          <MapPinIcon size={11} />
                          {reminder.block.location}
                        </p>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <BlockModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => loadData(true)}
        block={editingBlock}
        initialDate={modalInitialDate ?? brief.today.date}
        tasks={tasks}
      />
    </div>
  );
}

function DayTimelineCard({
  title,
  subtitle,
  blocks,
  assignmentsDueCount,
  busyBlockIds,
  onToggleCompleted,
  onEditBlock,
  onAddBlock,
}: {
  title: string;
  subtitle: string;
  blocks: DailyBlock[];
  assignmentsDueCount: number;
  busyBlockIds: Set<number>;
  onToggleCompleted: (block: DailyBlock) => void;
  onEditBlock: (block: DailyBlock) => void;
  onAddBlock: () => void;
}) {
  const completedCount = blocks.filter((b) => b.completed).length;

  return (
    <section className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-zinc-100 px-5 py-3.5">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className="text-base font-semibold tracking-tight text-zinc-900">{title}</h2>
          <span className="text-xs text-zinc-500">{subtitle}</span>
          {blocks.length > 0 && (
            <span className="text-[11px] text-zinc-400 tabular-nums">
              · {completedCount}/{blocks.length} fait{completedCount > 1 ? "s" : ""}
            </span>
          )}
          {assignmentsDueCount > 0 && (
            <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
              {assignmentsDueCount} devoir{assignmentsDueCount > 1 ? "s" : ""} dû
              {assignmentsDueCount > 1 ? "s" : ""}
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={onAddBlock}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-white px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50"
        >
          <PlusIcon size={13} />
          Bloc
        </button>
      </div>

      {blocks.length === 0 ? (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-zinc-500">Aucun créneau planifié.</p>
          <button
            type="button"
            onClick={onAddBlock}
            className="mt-2.5 text-xs font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
          >
            Ajouter un cours, un RDV ou un bloc d&apos;étude
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-zinc-100">
          {blocks.map((block) => {
            const meta = BLOCK_CATEGORY_META[block.category];
            const duration = blockDurationMinutes(block);
            const isBusy = busyBlockIds.has(block.id);

            return (
              <li
                key={block.id}
                className={`group flex items-stretch gap-3 px-4 py-3 transition-colors hover:bg-zinc-50/70 sm:gap-4 sm:px-5 ${
                  block.completed ? "opacity-60" : ""
                }`}
              >
                {/* Colonne horaires */}
                <button
                  type="button"
                  onClick={() => onEditBlock(block)}
                  className="flex w-[54px] shrink-0 flex-col items-end justify-center text-right font-mono tabular-nums"
                >
                  <span className="text-[13px] font-medium leading-tight text-zinc-900">
                    {block.startTime}
                  </span>
                  <span className="mt-0.5 text-[11px] leading-tight text-zinc-400">
                    {block.endTime}
                  </span>
                </button>

                {/* Barre verticale couleur catégorie */}
                <div className="flex items-stretch py-0.5">
                  <span className={`w-[3px] rounded-full ${meta.bar}`} />
                </div>

                {/* Contenu */}
                <button
                  type="button"
                  onClick={() => onEditBlock(block)}
                  className="flex min-w-0 flex-1 flex-col justify-center text-left"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-sm font-medium leading-snug ${
                        block.completed ? "line-through text-zinc-500" : "text-zinc-900"
                      }`}
                    >
                      {block.title}
                    </span>
                    <span
                      className={`rounded-md border px-1.5 py-0.25 text-[10px] font-medium ${meta.bg} ${meta.border} ${meta.text}`}
                    >
                      {meta.shortLabel}
                    </span>
                    {block.externalUid && (
                      <span
                        className="rounded-md bg-sky-50 px-1.5 py-0.25 text-[10px] font-medium text-sky-700"
                        title="Synchronisé depuis Hyperplanning"
                      >
                        HP
                      </span>
                    )}
                  </div>

                  <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                    <span className="tabular-nums">{formatDuration(duration)}</span>
                    {block.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPinIcon size={12} className="text-zinc-400" />
                        <span className="truncate max-w-[180px] sm:max-w-xs">{block.location}</span>
                      </span>
                    )}
                    {block.reminderMinutesBefore !== null && (
                      <span className="inline-flex items-center gap-1 text-amber-700">
                        <BellIcon size={11} />
                        {formatReminderLead(block.reminderMinutesBefore)}
                      </span>
                    )}
                    {block.linkedTaskId !== null && (
                      <span className="inline-flex items-center gap-1 text-zinc-400">
                        <LinkIcon size={11} />
                        Lié
                      </span>
                    )}
                  </div>
                </button>

                {/* Bouton fait / pas fait */}
                <div className="flex items-center pl-1">
                  <button
                    type="button"
                    onClick={() => onToggleCompleted(block)}
                    disabled={isBusy}
                    aria-label={
                      block.completed ? `Marquer ${block.title} à faire` : `Marquer ${block.title} fait`
                    }
                    className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                      block.completed
                        ? "border-emerald-600 bg-emerald-600 text-white"
                        : "border-zinc-300 bg-white text-transparent hover:border-zinc-500"
                    } ${isBusy ? "opacity-50" : ""}`}
                  >
                    <CheckIcon size={12} strokeWidth={2.4} />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
