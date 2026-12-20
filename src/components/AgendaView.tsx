"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { DailyBlock, Task } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import {
  addDaysCalendar,
  BLOCK_CATEGORY_META,
  BLOCK_CATEGORY_VALUES,
  blockDurationMinutes,
  DEFAULT_TIMEZONE,
  formatDateLong,
  formatDateShort,
  formatDayHeaderParts,
  formatDuration,
  formatInstant,
  formatReminderLead,
  getWeekDates,
  todayCalendar,
} from "@/lib/format";
import { useLastSyncReport } from "@/lib/sync-store";
import {
  AlertCircleIcon,
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  InfoIcon,
  LinkIcon,
  MapPinIcon,
  PlusIcon,
  RefreshCwIcon,
} from "@/components/icons";
import { BlockModal } from "@/components/BlockModal";

type ViewMode = "day" | "week";

const emptySubscribe = () => () => {};

export function AgendaView() {
  const today = useSyncExternalStore(
    emptySubscribe,
    () => todayCalendar(DEFAULT_TIMEZONE),
    () => "",
  );
  const [selectedDateOverride, setSelectedDateOverride] = useState<string | null>(null);
  const selectedDate = selectedDateOverride ?? today;
  const setSelectedDate = (next: string) => setSelectedDateOverride(next);

  const [viewModeOverride, setViewModeOverride] = useState<ViewMode | null>(null);
  const defaultViewMode = useSyncExternalStore<ViewMode>(
    emptySubscribe,
    () => (window.innerWidth < 768 ? "day" : "week"),
    () => "week",
  );
  const viewMode = viewModeOverride ?? defaultViewMode;
  const setViewMode = (next: ViewMode) => setViewModeOverride(next);

  const [blocks, setBlocks] = useState<DailyBlock[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [hasHyperplanningUrl, setHasHyperplanningUrl] = useState(false);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [showSkipped, setShowSkipped] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState<DailyBlock["category"] | "all">("all");

  const [lastSync, setLastSync] = useLastSyncReport();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBlock, setEditingBlock] = useState<DailyBlock | null>(null);
  const [modalInitialDate, setModalInitialDate] = useState<string | undefined>(undefined);

  const loadData = useCallback(async () => {
    try {
      const [allBlocks, allTasks, settings] = await Promise.all([
        api.getBlocks(),
        api.getTasks(),
        api.getSettings(),
      ]);
      setError(null);
      setBlocks(allBlocks);
      setTasks(allTasks);
      setHasHyperplanningUrl(Boolean(settings.hyperplanningUrl));
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Impossible de charger l'agenda.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.getBlocks(), api.getTasks(), api.getSettings()])
      .then(([allBlocks, allTasks, settings]) => {
        if (!active) return;
        setError(null);
        setBlocks(allBlocks);
        setTasks(allTasks);
        setHasHyperplanningUrl(Boolean(settings.hyperplanningUrl));
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiClientError ? err.message : "Impossible de charger l'agenda.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleQuickSync = async () => {
    setSyncing(true);
    setSyncMessage(null);
    try {
      const report = await api.syncHyperplanning();
      setLastSync(report);
      await loadData();
      setSyncMessage(
        `Synchro OK : ${report.created} importé${report.created > 1 ? "s" : ""}, ${report.updated} mis à jour, ${report.deleted} supprimé${report.deleted > 1 ? "s" : ""}.`,
      );
    } catch (err) {
      setSyncMessage(err instanceof ApiClientError ? err.message : "Échec de la synchronisation.");
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleCompleted = async (block: DailyBlock) => {
    try {
      const updated = await api.patchBlock(block.id, { completed: !block.completed });
      setBlocks((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    } catch {
      // ignore
    }
  };

  const openCreate = (date: string) => {
    setEditingBlock(null);
    setModalInitialDate(date);
    setModalOpen(true);
  };

  const openEdit = (block: DailyBlock) => {
    setEditingBlock(block);
    setModalInitialDate(block.date);
    setModalOpen(true);
  };

  const filteredBlocks = useMemo(() => {
    if (categoryFilter === "all") return blocks;
    return blocks.filter((b) => b.category === categoryFilter);
  }, [blocks, categoryFilter]);

  const weekDates = useMemo(
    () => (selectedDate ? getWeekDates(selectedDate) : []),
    [selectedDate],
  );

  const blocksByDate = useMemo(() => {
    const map = new Map<string, DailyBlock[]>();
    for (const block of filteredBlocks) {
      const list = map.get(block.date) ?? [];
      list.push(block);
      map.set(block.date, list);
    }
    return map;
  }, [filteredBlocks]);

  const handleNavigate = (direction: -1 | 1) => {
    if (!selectedDate) return;
    setSelectedDate(addDaysCalendar(selectedDate, viewMode === "week" ? direction * 7 : direction));
  };

  const rangeLabel = useMemo(() => {
    if (!selectedDate) return "";
    if (viewMode === "day") return formatDateLong(selectedDate, DEFAULT_TIMEZONE);
    if (weekDates.length === 7) {
      return `${formatDateShort(weekDates[0], DEFAULT_TIMEZONE)} — ${formatDateShort(
        weekDates[6],
        DEFAULT_TIMEZONE,
      )}`;
    }
    return "";
  }, [selectedDate, viewMode, weekDates]);

  const dayBlocks = selectedDate ? blocksByDate.get(selectedDate) ?? [] : [];

  return (
    <div className="space-y-5">
      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-[26px]">
            Agenda
          </h1>
          <p className="mt-1 text-sm text-zinc-500">{rangeLabel || "Chargement…"}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasHyperplanningUrl && (
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={syncing}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:opacity-50"
              title="Synchroniser Hyperplanning"
            >
              <RefreshCwIcon size={14} className={syncing ? "animate-spin" : ""} />
              <span className="hidden sm:inline">{syncing ? "Synchro…" : "Synchroniser"}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreate(selectedDate || today)}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
          >
            <PlusIcon size={15} />
            Nouveau bloc
          </button>
        </div>
      </div>

      {/* Feedback discret après synchro */}
      {syncMessage && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs text-zinc-700">
          <span>{syncMessage}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-zinc-400 hover:text-zinc-700"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Encart discret des événements ignorés (skipped) après une synchro */}
      {lastSync && lastSync.skippedCount > 0 && (
        <div className="rounded-xl border border-stone-200/90 bg-stone-50/70">
          <button
            type="button"
            onClick={() => setShowSkipped((prev) => !prev)}
            className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left"
          >
            <div className="flex items-center gap-2 text-xs text-stone-600">
              <InfoIcon size={14} className="shrink-0 text-stone-400" />
              <span>
                <span className="font-medium text-stone-800 tabular-nums">
                  {lastSync.skippedCount}
                </span>{" "}
                événement{lastSync.skippedCount > 1 ? "s" : ""} ignoré
                {lastSync.skippedCount > 1 ? "s" : ""} lors de la dernière synchronisation
                <span className="hidden text-stone-400 sm:inline">
                  {" "}
                  ({formatInstant(lastSync.lastSyncAt, DEFAULT_TIMEZONE)})
                </span>
              </span>
            </div>
            <ChevronDownIcon
              size={14}
              className={`shrink-0 text-stone-400 transition-transform ${
                showSkipped ? "rotate-180" : ""
              }`}
            />
          </button>

          {showSkipped && (
            <div className="border-t border-stone-200/70 px-4 py-3">
              {lastSync.skipped.length > 0 ? (
                <ul className="space-y-1.5 text-xs">
                  {lastSync.skipped.map((item, idx) => (
                    <li
                      key={`${item.uid ?? "no-uid"}-${idx}`}
                      className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-white/80 px-3 py-1.5 ring-1 ring-stone-200/60"
                    >
                      <span className="font-medium text-stone-700">{item.summary}</span>
                      <span className="text-stone-500">{item.reason}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-stone-500">
                  Certains événements invalides n&apos;ont pas pu être détaillés.
                </p>
              )}
              <div className="mt-2.5 text-right">
                <Link
                  href="/reglages"
                  className="text-[11px] font-medium text-stone-600 underline underline-offset-4 hover:text-stone-900"
                >
                  Voir le détail dans Réglages
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Barre d'outils : navigation dates + toggle Jour / Semaine + filtres catégories */}
      <div className="flex flex-col gap-3 rounded-2xl border border-zinc-200/80 bg-white p-3.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center justify-between gap-2 sm:justify-start">
          <div className="inline-flex items-center rounded-xl border border-zinc-200/80 bg-zinc-50 p-0.5">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-white hover:text-zinc-900"
              aria-label={viewMode === "week" ? "Semaine précédente" : "Jour précédent"}
            >
              <ChevronLeftIcon size={16} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="rounded-lg px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-white hover:text-zinc-900"
            >
              Aujourd&apos;hui
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              className="rounded-lg p-1.5 text-zinc-600 hover:bg-white hover:text-zinc-900"
              aria-label={viewMode === "week" ? "Semaine suivante" : "Jour suivant"}
            >
              <ChevronRightIcon size={16} />
            </button>
          </div>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            aria-label="Choisir une date"
            className="h-8 rounded-xl border border-zinc-200 bg-white px-2.5 text-xs tabular-nums text-zinc-700 focus:border-zinc-400 focus:outline-none"
          />
        </div>

        <div className="inline-flex self-start rounded-xl border border-zinc-200/80 bg-zinc-50 p-0.5 sm:self-auto">
          {(["day", "week"] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setViewMode(mode)}
              className={`rounded-[10px] px-3.5 py-1.5 text-xs font-medium transition-all ${
                viewMode === mode
                  ? "bg-white text-zinc-900 shadow-xs"
                  : "text-zinc-500 hover:text-zinc-800"
              }`}
            >
              {mode === "day" ? "Jour" : "Semaine"}
            </button>
          ))}
        </div>
      </div>

      {/* Filtres discrets par catégorie */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setCategoryFilter("all")}
          className={`rounded-full border px-3 py-1 text-xs transition-colors ${
            categoryFilter === "all"
              ? "border-zinc-900 bg-zinc-900 font-medium text-white"
              : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
          }`}
        >
          Toutes
        </button>
        {BLOCK_CATEGORY_VALUES.map((cat) => {
          const meta = BLOCK_CATEGORY_META[cat];
          const active = categoryFilter === cat;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(active ? "all" : cat)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs transition-colors ${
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

      {/* Contenu principal */}
      {loading ? (
        <div className="h-72 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center">
          <AlertCircleIcon size={20} className="mx-auto text-rose-500" />
          <p className="mt-2 text-sm text-zinc-800">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-3 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white"
          >
            Réessayer
          </button>
        </div>
      ) : viewMode === "day" ? (
        <section className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
          <div className="flex items-center justify-between border-b border-zinc-100 px-5 py-3.5">
            <div>
              <h2 className="text-base font-semibold text-zinc-900">
                {selectedDate ? formatDateLong(selectedDate, DEFAULT_TIMEZONE) : ""}
              </h2>
              <p className="text-xs text-zinc-400 tabular-nums">
                {dayBlocks.length} créneau{dayBlocks.length > 1 ? "x" : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openCreate(selectedDate)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
            >
              <PlusIcon size={13} />
              Ajouter
            </button>
          </div>

          {dayBlocks.length === 0 ? (
            <div className="px-5 py-12 text-center">
              <p className="text-sm text-zinc-500">Aucun créneau pour cette journée.</p>
              <button
                type="button"
                onClick={() => openCreate(selectedDate)}
                className="mt-2 text-xs font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
              >
                Créer un bloc
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-zinc-100">
              {dayBlocks.map((block) => {
                const meta = BLOCK_CATEGORY_META[block.category];
                return (
                  <li
                    key={block.id}
                    className={`flex items-stretch gap-3.5 px-4 py-3.5 transition-colors hover:bg-zinc-50/70 sm:px-5 ${
                      block.completed ? "opacity-60" : ""
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => openEdit(block)}
                      className="flex w-14 shrink-0 flex-col items-end justify-center font-mono tabular-nums"
                    >
                      <span className="text-sm font-medium text-zinc-900">{block.startTime}</span>
                      <span className="text-[11px] text-zinc-400">{block.endTime}</span>
                    </button>

                    <span className={`w-[3px] shrink-0 rounded-full ${meta.bar}`} />

                    <button
                      type="button"
                      onClick={() => openEdit(block)}
                      className="flex min-w-0 flex-1 flex-col justify-center text-left"
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`text-sm font-medium ${
                            block.completed ? "line-through text-zinc-500" : "text-zinc-900"
                          }`}
                        >
                          {block.title}
                        </span>
                        <span
                          className={`rounded-md border px-1.5 py-0.25 text-[10px] font-medium ${meta.bg} ${meta.border} ${meta.text}`}
                        >
                          {meta.label}
                        </span>
                        {block.externalUid && (
                          <span className="rounded-md bg-sky-50 px-1.5 py-0.25 text-[10px] font-medium text-sky-700">
                            Hyperplanning
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-500">
                        <span className="tabular-nums">
                          {formatDuration(blockDurationMinutes(block))}
                        </span>
                        {block.location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPinIcon size={12} className="text-zinc-400" />
                            {block.location}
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
                            Tâche liée
                          </span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center">
                      <button
                        type="button"
                        onClick={() => handleToggleCompleted(block)}
                        aria-label={block.completed ? "Marquer à faire" : "Marquer fait"}
                        className={`flex h-6 w-6 items-center justify-center rounded-full border transition-colors ${
                          block.completed
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-zinc-300 bg-white text-transparent hover:border-zinc-500"
                        }`}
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
      ) : (
        /* Vue Semaine claire et responsive */
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7 lg:gap-2.5">
          {weekDates.map((date) => {
            const parts = formatDayHeaderParts(date, DEFAULT_TIMEZONE);
            const isToday = date === today;
            const list = blocksByDate.get(date) ?? [];
            return (
              <section
                key={date}
                className={`flex flex-col rounded-2xl border bg-white transition-colors ${
                  isToday ? "border-zinc-900/30 ring-1 ring-zinc-900/10" : "border-zinc-200/80"
                }`}
              >
                <div
                  className={`flex items-center justify-between border-b px-3 py-2.5 ${
                    isToday ? "border-zinc-200/80 bg-stone-50/80 rounded-t-2xl" : "border-zinc-100"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(date);
                      setViewMode("day");
                    }}
                    className="flex items-baseline gap-1.5 text-left hover:opacity-80"
                  >
                    <span className="text-[11px] font-medium uppercase tracking-wide text-zinc-500">
                      {parts.weekday.replace(".", "")}
                    </span>
                    <span
                      className={`text-sm font-semibold tabular-nums ${
                        isToday
                          ? "flex h-6 w-6 items-center justify-center rounded-full bg-zinc-900 text-white text-xs"
                          : "text-zinc-900"
                      }`}
                    >
                      {parts.day}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCreate(date)}
                    className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-800"
                    aria-label={`Ajouter un bloc le ${date}`}
                  >
                    <PlusIcon size={13} />
                  </button>
                </div>

                <div className="flex flex-1 flex-col gap-1.5 p-2">
                  {list.length === 0 ? (
                    <p className="py-4 text-center text-[11px] text-zinc-300">—</p>
                  ) : (
                    list.map((block) => {
                      const meta = BLOCK_CATEGORY_META[block.category];
                      return (
                        <button
                          key={block.id}
                          type="button"
                          onClick={() => openEdit(block)}
                          className={`group rounded-xl border p-2 text-left transition-colors ${meta.bg} ${meta.border} hover:brightness-[0.98] ${
                            block.completed ? "opacity-55" : ""
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className={`font-mono text-[10px] font-semibold tabular-nums ${meta.text}`}>
                              {block.startTime}
                            </span>
                            {block.reminderMinutesBefore !== null && (
                              <BellIcon size={10} className="text-amber-700" />
                            )}
                          </div>
                          <p
                            className={`mt-0.5 text-xs font-medium leading-snug text-zinc-900 line-clamp-2 ${
                              block.completed ? "line-through text-zinc-500" : ""
                            }`}
                          >
                            {block.title}
                          </p>
                          {block.location && (
                            <p className="mt-1 truncate text-[10px] text-zinc-500">
                              {block.location}
                            </p>
                          )}
                        </button>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </div>
      )}

      <BlockModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={loadData}
        block={editingBlock}
        initialDate={modalInitialDate ?? (selectedDate || today)}
        tasks={tasks}
      />
    </div>
  );
}
