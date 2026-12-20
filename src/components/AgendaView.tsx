"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { DailyBlock, Task } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import {
  addDaysCalendar,
  BLOCK_CATEGORY_META,
  BLOCK_CATEGORY_VALUES,
  DEFAULT_TIMEZONE,
  formatDateShort,
  formatDayHeaderParts,
  getWeekDates,
  todayCalendar,
} from "@/lib/format";
import { useLastSyncReport } from "@/lib/sync-store";
import {
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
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
      setError(err instanceof ApiClientError ? err.message : "Erreur de chargement.");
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
        setError(err instanceof ApiClientError ? err.message : "Erreur de chargement.");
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
      setSyncMessage(`+${report.created} · ~${report.updated} · -${report.deleted}`);
    } catch (err) {
      setSyncMessage(err instanceof ApiClientError ? err.message : "Échec de synchronisation.");
    } finally {
      setSyncing(false);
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
    if (viewMode === "day") return formatDateShort(selectedDate, DEFAULT_TIMEZONE);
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
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
            Agenda
          </h1>
          {rangeLabel && (
            <span className="text-[13px] text-[#999999] tabular-nums">{rangeLabel}</span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {hasHyperplanningUrl && (
            <button
              type="button"
              onClick={handleQuickSync}
              disabled={syncing}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#EAEAEA] bg-white text-[#666666] transition-colors duration-150 hover:text-[#111111] disabled:opacity-50"
              aria-label="Synchroniser"
            >
              <RefreshCwIcon size={14} className={syncing ? "animate-spin" : ""} />
            </button>
          )}
          <button
            type="button"
            onClick={() => openCreate(selectedDate || today)}
            className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#18181B] px-3 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111]"
          >
            <PlusIcon size={14} />
            <span className="hidden sm:inline">Créneau</span>
          </button>
        </div>
      </div>

      {/* Statut synchro minimal */}
      {syncMessage && (
        <div className="flex items-center justify-between border-b border-[#EAEAEA] pb-2 text-[12px] text-[#666666]">
          <span className="font-mono tabular-nums">{syncMessage}</span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-[#999999] transition-colors duration-150 hover:text-[#111111]"
          >
            Fermer
          </button>
        </div>
      )}

      {/* Événements ignorés (discret, repliable) */}
      {lastSync && lastSync.skippedCount > 0 && (
        <div className="border-b border-[#F0F0F0] pb-2">
          <button
            type="button"
            onClick={() => setShowSkipped((prev) => !prev)}
            className="flex w-full items-center justify-between py-1 text-left text-[12px] text-[#999999] transition-colors duration-150 hover:text-[#666666]"
          >
            <span className="tabular-nums">
              {lastSync.skippedCount} ignoré{lastSync.skippedCount > 1 ? "s" : ""}
            </span>
            <ChevronDownIcon
              size={13}
              className={`transition-transform duration-150 ${showSkipped ? "rotate-180" : ""}`}
            />
          </button>

          {showSkipped && (
            <div className="mt-1 space-y-1 pb-2">
              {lastSync.skipped.length > 0 && (
                <ul className="divide-y divide-[#F0F0F0] border-t border-[#F0F0F0] text-[12px]">
                  {lastSync.skipped.map((item, idx) => (
                    <li
                      key={`${item.uid ?? "no-uid"}-${idx}`}
                      className="flex items-baseline justify-between gap-4 py-1.5"
                    >
                      <span className="truncate text-[#666666]">{item.summary}</span>
                      <span className="shrink-0 text-[#999999]">{item.reason}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Link
                href="/reglages"
                className="inline-block pt-1 text-[11px] text-[#666666] underline underline-offset-4 hover:text-[#111111]"
              >
                Réglages
              </Link>
            </div>
          )}
        </div>
      )}

      {/* Barre d'outils */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#EAEAEA] pb-3.5">
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center rounded-md border border-[#EAEAEA] bg-white">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              className="px-2 py-1.5 text-[#666666] transition-colors duration-150 hover:text-[#111111]"
              aria-label="Précédent"
            >
              <ChevronLeftIcon size={14} />
            </button>
            <button
              type="button"
              onClick={() => setSelectedDate(today)}
              className="border-x border-[#F0F0F0] px-2.5 py-1 text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
            >
              Aujourd&apos;hui
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              className="px-2 py-1.5 text-[#666666] transition-colors duration-150 hover:text-[#111111]"
              aria-label="Suivant"
            >
              <ChevronRightIcon size={14} />
            </button>
          </div>

          <input
            type="date"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) setSelectedDate(e.target.value);
            }}
            aria-label="Date"
            className="h-[30px] rounded-md border border-[#EAEAEA] bg-white px-2 text-[12px] tabular-nums text-[#666666] focus:border-[#18181B] focus:outline-none"
          />
        </div>

        <div className="inline-flex items-center gap-4 text-[13px]">
          {(["day", "week"] as const).map((mode) => {
            const active = viewMode === mode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`pb-0.5 transition-colors duration-150 ${
                  active
                    ? "border-b border-[#0F766E] font-medium text-[#111111]"
                    : "border-b border-transparent text-[#999999] hover:text-[#666666]"
                }`}
              >
                {mode === "day" ? "Jour" : "Semaine"}
              </button>
            );
          })}
        </div>
      </div>

      {/* Filtres catégories (points 6px + texte) */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[12px]">
        <button
          type="button"
          onClick={() => setCategoryFilter("all")}
          className={`transition-colors duration-150 ${
            categoryFilter === "all"
              ? "font-medium text-[#111111]"
              : "text-[#999999] hover:text-[#666666]"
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
              className={`inline-flex items-center gap-1.5 transition-colors duration-150 ${
                active
                  ? "font-medium text-[#111111]"
                  : "text-[#999999] hover:text-[#666666]"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
              {meta.shortLabel}
            </button>
          );
        })}
      </div>

      {/* Contenu */}
      {loading ? (
        <div className="h-64 animate-pulse rounded-lg border border-[#EAEAEA] bg-white" />
      ) : error ? (
        <div className="rounded-lg border border-[#EAEAEA] bg-white px-6 py-10 text-center">
          <p className="text-[13px] text-[#666666]">{error}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-4 rounded-md bg-[#18181B] px-3.5 py-1.5 text-[13px] font-medium text-white"
          >
            Réessayer
          </button>
        </div>
      ) : viewMode === "day" ? (
        dayBlocks.length === 0 ? (
          <div className="border-t border-[#F0F0F0] py-12 text-center">
            <p className="text-[13px] text-[#999999]">—</p>
            <button
              type="button"
              onClick={() => openCreate(selectedDate)}
              className="mt-2 text-[12px] text-[#666666] underline underline-offset-4 hover:text-[#111111]"
            >
              Ajouter
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
            {dayBlocks.map((block) => {
              const meta = BLOCK_CATEGORY_META[block.category];
              const secondaryParts = [meta.shortLabel, block.location].filter(Boolean);
              return (
                <li key={block.id}>
                  <button
                    type="button"
                    onClick={() => openEdit(block)}
                    className={`flex w-full items-center gap-4 px-4 py-3 text-left transition-colors duration-150 hover:bg-[#FAFAFA] ${
                      block.completed ? "opacity-45" : ""
                    }`}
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

                    <span className="hidden shrink-0 truncate text-[12px] text-[#999999] sm:inline max-w-[200px]">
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
        )
      ) : (
        /* Vue Semaine sobre en liste de colonnes avec filets fins */
        <div className="divide-y divide-[#EAEAEA] overflow-hidden rounded-lg border border-[#EAEAEA] bg-white lg:grid lg:grid-cols-7 lg:divide-x lg:divide-y-0">
          {weekDates.map((date) => {
            const parts = formatDayHeaderParts(date, DEFAULT_TIMEZONE);
            const isToday = date === today;
            const list = blocksByDate.get(date) ?? [];
            return (
              <section key={date} className="flex flex-col">
                <div className="flex items-center justify-between border-b border-[#F0F0F0] px-3 py-2">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedDate(date);
                      setViewMode("day");
                    }}
                    className="flex items-baseline gap-1.5 text-left transition-colors duration-150 hover:opacity-75"
                  >
                    <span className="text-[11px] uppercase tracking-wide text-[#999999]">
                      {parts.weekday.replace(".", "")}
                    </span>
                    <span
                      className={`font-mono text-[12px] tabular-nums ${
                        isToday ? "font-semibold text-[#0F766E]" : "font-medium text-[#111111]"
                      }`}
                    >
                      {parts.day}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => openCreate(date)}
                    className="rounded p-0.5 text-[#CCCCCC] transition-colors duration-150 hover:text-[#111111]"
                    aria-label={`Ajouter le ${date}`}
                  >
                    <PlusIcon size={12} />
                  </button>
                </div>

                <div className="flex-1 divide-y divide-[#F5F5F5]">
                  {list.length === 0 ? (
                    <div className="px-3 py-4 text-center text-[11px] text-[#DDDDDD]">—</div>
                  ) : (
                    list.map((block) => {
                      const meta = BLOCK_CATEGORY_META[block.category];
                      return (
                        <button
                          key={block.id}
                          type="button"
                          onClick={() => openEdit(block)}
                          className={`block w-full px-3 py-2 text-left transition-colors duration-150 hover:bg-[#FAFAFA] ${
                            block.completed ? "opacity-45" : ""
                          }`}
                        >
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`h-1.5 w-1.5 shrink-0 rounded-full ${meta.dot}`}
                              aria-hidden="true"
                            />
                            <span className="font-mono text-[11px] text-[#666666] tabular-nums">
                              {block.startTime}
                            </span>
                          </div>
                          <p
                            className={`mt-0.5 text-[12px] leading-snug line-clamp-2 ${
                              block.completed ? "line-through text-[#666666]" : "text-[#111111]"
                            }`}
                          >
                            {block.title}
                          </p>
                          {block.location && (
                            <p className="mt-0.5 truncate text-[11px] text-[#999999]">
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
