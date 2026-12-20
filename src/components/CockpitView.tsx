"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DailyBlock, Task } from "@/db/schema";
import type { DayBrief, TodayBrief } from "@/lib/brief";
import { api, ApiClientError } from "@/lib/api-client";
import {
  BLOCK_CATEGORY_META,
  formatCountdown,
  formatDateShort,
  formatDuration,
  formatInstantTime,
} from "@/lib/format";
import {
  CheckIcon,
  MinusIcon,
  PlusIcon,
  RefreshCwIcon,
} from "@/components/icons";
import { BlockModal } from "@/components/BlockModal";

/** Le soir (à partir de 17 h) ou s'il n'y a plus rien aujourd'hui, on met en avant le réveil de demain. */
function preferredWakeTab(brief: TodayBrief): "today" | "tomorrow" {
  const currentHour = Number(
    new Intl.DateTimeFormat("fr-FR", { timeZone: brief.timeZone, hour: "numeric", hourCycle: "h23" }).format(
      new Date(brief.generatedAt),
    ),
  );
  const nothingLeftToday = !brief.today.firstEvent && Boolean(brief.tomorrow.firstEvent);
  return currentHour >= 17 || nothingLeftToday ? "tomorrow" : "today";
}

export function CockpitView() {
  const [brief, setBrief] = useState<TodayBrief | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [wakeTab, setWakeTab] = useState<"today" | "tomorrow">("today");
  const tabInitialized = useRef(false);
  const [savingPrep, setSavingPrep] = useState(false);
  const [prepError, setPrepError] = useState<string | null>(null);

  // Modal bloc (création / édition)
  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<DailyBlock | null>(null);
  const [modalInitialDate, setModalInitialDate] = useState<string | undefined>(undefined);
  const [busyBlockIds, setBusyBlockIds] = useState<Set<number>>(new Set());

  const applyData = useCallback((briefData: TodayBrief, tasksData: Task[]) => {
    setError(null);
    setBrief(briefData);
    setTasks(tasksData);
    if (!tabInitialized.current) {
      tabInitialized.current = true;
      setWakeTab(preferredWakeTab(briefData));
    }
  }, []);

  /**
   * Charge le brief et les tâches. `isActive` évite d'écrire dans l'état après démontage.
   * Chaîne `.then()` : les setState restent dans des callbacks (appelable depuis un effet).
   */
  const loadData = useCallback(
    (isActive: () => boolean = () => true) =>
      Promise.all([api.getTodayBrief(), api.getTasks()])
        .then(([briefData, tasksData]) => {
          if (isActive()) applyData(briefData, tasksData);
        })
        .catch((err: unknown) => {
          if (isActive()) setError(err instanceof ApiClientError ? err.message : "Erreur de chargement.");
        })
        .finally(() => {
          if (isActive()) {
            setLoading(false);
            setRefreshing(false);
          }
        }),
    [applyData],
  );

  useEffect(() => {
    let active = true;
    void loadData(() => active);
    return () => {
      active = false;
    };
  }, [loadData]);

  const refresh = () => {
    setRefreshing(true);
    void loadData();
  };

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
      setPrepError(err instanceof ApiClientError ? err.message : "Erreur de sauvegarde.");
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
      // ignore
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
      <div className="space-y-8">
        <div className="h-7 w-28 animate-pulse rounded bg-[#EAEAEA]/60" />
        <div className="h-24 w-full animate-pulse rounded-lg border border-[#EAEAEA] bg-white" />
        <div className="h-64 w-full animate-pulse rounded-lg border border-[#EAEAEA] bg-white" />
      </div>
    );
  }

  if (error || !brief) {
    return (
      <div className="rounded-lg border border-[#EAEAEA] bg-white px-6 py-10 text-center">
        <p className="text-[13px] text-[#666666]">{error ?? "Données indisponibles."}</p>
        <button
          type="button"
          onClick={() => void loadData()}
          className="mt-4 rounded-md bg-[#18181B] px-3.5 py-1.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111]"
        >
          Réessayer
        </button>
      </div>
    );
  }

  const activeDay: DayBrief = wakeTab === "today" ? brief.today : brief.tomorrow;

  return (
    <div className="space-y-10">
      {/* En-tête */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
          Cockpit
        </h1>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={refresh}
            disabled={refreshing}
            className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#EAEAEA] bg-white text-[#666666] transition-colors duration-150 hover:text-[#111111] disabled:opacity-50"
            aria-label="Actualiser"
          >
            <RefreshCwIcon size={14} className={refreshing ? "animate-spin" : ""} />
          </button>
          <button
            type="button"
            onClick={() => openCreateModal(brief.today.date)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#18181B] px-3 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111]"
          >
            <PlusIcon size={14} />
            <span className="hidden sm:inline">Créneau</span>
          </button>
        </div>
      </div>

      {/* Bloc Réveil */}
      <section
        aria-label="Réveil"
        className="border-b border-[#EAEAEA] pb-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="inline-flex items-center gap-4 text-[13px]">
            {(["today", "tomorrow"] as const).map((tab) => {
              const active = wakeTab === tab;
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setWakeTab(tab)}
                  className={`pb-1 transition-colors duration-150 ${
                    active
                      ? "border-b border-[#0F766E] font-medium text-[#111111]"
                      : "border-b border-transparent text-[#999999] hover:text-[#666666]"
                  }`}
                >
                  {tab === "today" ? "Aujourd'hui" : "Demain"}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-1.5 text-[12px] text-[#666666]">
            <button
              type="button"
              onClick={() => handlePrepChange(brief.prepMinutesBeforeFirstEvent - 5)}
              disabled={savingPrep || brief.prepMinutesBeforeFirstEvent <= 0}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#EAEAEA] bg-white text-[#666666] transition-colors duration-150 hover:text-[#111111] disabled:opacity-40"
              aria-label="Retirer 5 minutes"
            >
              <MinusIcon size={12} />
            </button>
            <span className="min-w-[54px] text-center font-mono text-[12px] text-[#111111] tabular-nums">
              {formatDuration(brief.prepMinutesBeforeFirstEvent)}
            </span>
            <button
              type="button"
              onClick={() => handlePrepChange(brief.prepMinutesBeforeFirstEvent + 5)}
              disabled={savingPrep || brief.prepMinutesBeforeFirstEvent >= 360}
              className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-[#EAEAEA] bg-white text-[#666666] transition-colors duration-150 hover:text-[#111111] disabled:opacity-40"
              aria-label="Ajouter 5 minutes"
            >
              <PlusIcon size={12} />
            </button>
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row sm:items-baseline sm:gap-6">
          {activeDay.wakeUp && activeDay.firstEvent ? (
            <>
              <div className="flex items-baseline gap-2.5">
                <span className="h-2 w-2 rounded-full bg-[#0F766E] self-center" aria-hidden="true" />
                <span className="font-mono text-[44px] font-medium leading-none tracking-tight text-[#111111] tabular-nums sm:text-[52px]">
                  {activeDay.wakeUp.time}
                </span>
                {activeDay.wakeUp.date !== activeDay.date && (
                  <span className="text-[12px] text-[#999999]">veille</span>
                )}
              </div>

              <button
                type="button"
                onClick={() => openEditModal(activeDay.firstEvent!)}
                className="truncate text-left text-[14px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
              >
                <span className="font-mono text-[#111111] tabular-nums">
                  {activeDay.firstEvent.startTime}
                </span>{" "}
                {activeDay.firstEvent.title}
                {activeDay.firstEvent.location && (
                  <span className="text-[#999999]"> · {activeDay.firstEvent.location}</span>
                )}
              </button>
            </>
          ) : (
            <span className="text-[28px] font-medium tracking-tight text-[#999999]">
              Libre
            </span>
          )}
        </div>
        {prepError && <p className="mt-2 text-[12px] text-[#B91C1C]">{prepError}</p>}
      </section>

      {/* Créneaux du jour */}
      <TimelineSection
        title="Aujourd'hui"
        dateLabel={formatDateShort(brief.today.date, brief.timeZone)}
        blocks={brief.today.blocks}
        busyBlockIds={busyBlockIds}
        onToggleCompleted={handleToggleCompleted}
        onEditBlock={openEditModal}
        onAddBlock={() => openCreateModal(brief.today.date)}
      />

      {/* Devoirs urgents (1 ligne chacun) */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#999999]">
            Urgents
          </h2>
          <Link
            href="/devoirs"
            className="text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
          >
            Devoirs
          </Link>
        </div>

        {brief.urgentAssignments.length === 0 ? (
          <p className="border-t border-[#F0F0F0] py-4 text-[13px] text-[#999999]">—</p>
        ) : (
          <ul className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
            {brief.urgentAssignments.map((assignment) => (
              <li
                key={assignment.id}
                className="flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-[#FAFAFA]"
              >
                <button
                  type="button"
                  onClick={() => handleMarkAssignmentSubmitted(assignment.id)}
                  aria-label={`Marquer ${assignment.title} comme rendu`}
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#CCCCCC] bg-white text-transparent transition-colors duration-150 hover:border-[#18181B] hover:text-[#18181B]"
                >
                  <CheckIcon size={10} strokeWidth={2.4} />
                </button>
                <span className="min-w-0 flex-1 truncate text-[13px] text-[#111111]">
                  {assignment.title}
                </span>
                <span className="hidden shrink-0 text-[12px] text-[#999999] sm:inline">
                  {assignment.courseName}
                </span>
                <span
                  className={`shrink-0 font-mono text-[12px] tabular-nums ${
                    assignment.overdue ? "font-medium text-[#111111]" : "text-[#666666]"
                  }`}
                >
                  {formatCountdown(assignment.deadline)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Demain */}
      <TimelineSection
        title="Demain"
        dateLabel={formatDateShort(brief.tomorrow.date, brief.timeZone)}
        blocks={brief.tomorrow.blocks}
        busyBlockIds={busyBlockIds}
        onToggleCompleted={handleToggleCompleted}
        onEditBlock={openEditModal}
        onAddBlock={() => openCreateModal(brief.tomorrow.date)}
      />

      {/* Rappels imminents (affichés uniquement s'il y en a) */}
      {brief.upcomingReminders.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#999999]">
              Rappels
            </h2>
            <Link
              href="/reglages"
              className="text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
            >
              Réglages
            </Link>
          </div>
          <ul className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
            {brief.upcomingReminders.map((reminder) => (
              <li key={reminder.block.id}>
                <button
                  type="button"
                  onClick={() => openEditModal(reminder.block)}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors duration-150 hover:bg-[#FAFAFA]"
                >
                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                      reminder.due ? "bg-[#0F766E]" : "bg-[#CCCCCC]"
                    }`}
                  />
                  <span className="min-w-0 flex-1 truncate text-[13px] text-[#111111]">
                    {reminder.block.title}
                  </span>
                  <span className="shrink-0 font-mono text-[12px] text-[#666666] tabular-nums">
                    {reminder.due ? "Maintenant" : formatInstantTime(reminder.remindAt, brief.timeZone)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      <BlockModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={refresh}
        block={editingBlock}
        initialDate={modalInitialDate ?? brief.today.date}
        tasks={tasks}
      />
    </div>
  );
}

function TimelineSection({
  title,
  dateLabel,
  blocks,
  busyBlockIds,
  onToggleCompleted,
  onEditBlock,
  onAddBlock,
}: {
  title: string;
  dateLabel: string;
  blocks: DailyBlock[];
  busyBlockIds: Set<number>;
  onToggleCompleted: (block: DailyBlock) => void;
  onEditBlock: (block: DailyBlock) => void;
  onAddBlock: () => void;
}) {
  return (
    <section className="space-y-2.5">
      <div className="flex items-center justify-between">
        <div className="flex items-baseline gap-2">
          <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#999999]">
            {title}
          </h2>
          <span className="text-[12px] text-[#999999]">{dateLabel}</span>
        </div>
        <button
          type="button"
          onClick={onAddBlock}
          className="inline-flex items-center gap-1 text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
        >
          <PlusIcon size={12} />
          Ajouter
        </button>
      </div>

      {blocks.length === 0 ? (
        <p className="border-t border-[#F0F0F0] py-4 text-[13px] text-[#999999]">—</p>
      ) : (
        <ul className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
          {blocks.map((block) => {
            const meta = BLOCK_CATEGORY_META[block.category];
            const isBusy = busyBlockIds.has(block.id);
            const secondaryParts = [
              meta.shortLabel,
              block.location,
            ].filter(Boolean);

            return (
              <li
                key={block.id}
                className={`flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-[#FAFAFA] sm:gap-4 ${
                  block.completed ? "opacity-45" : ""
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleCompleted(block)}
                  disabled={isBusy}
                  aria-label={block.completed ? "Marquer à faire" : "Marquer fait"}
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                    block.completed
                      ? "border-[#18181B] bg-[#18181B] text-white"
                      : "border-[#CCCCCC] bg-white text-transparent hover:border-[#18181B]"
                  } ${isBusy ? "opacity-50" : ""}`}
                >
                  <CheckIcon size={10} strokeWidth={2.4} />
                </button>

                <button
                  type="button"
                  onClick={() => onEditBlock(block)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-4"
                >
                  <span className="w-[46px] shrink-0 font-mono text-[12px] text-[#666666] tabular-nums">
                    {block.startTime}
                  </span>

                  <span
                    className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`}
                    aria-hidden="true"
                  />

                  <span
                    className={`min-w-0 flex-1 truncate text-[13px] ${
                      block.completed ? "line-through text-[#666666]" : "text-[#111111]"
                    }`}
                  >
                    {block.title}
                  </span>

                  <span className="hidden shrink-0 truncate text-[12px] text-[#999999] sm:inline max-w-[180px]">
                    {secondaryParts.join(" · ")}
                  </span>

                  <span className="shrink-0 font-mono text-[12px] text-[#999999] tabular-nums">
                    {block.endTime}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
