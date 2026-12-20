"use client";

/**
 * Stockage local du dernier rapport de synchro Hyperplanning (compteurs + `skipped` uniquement).
 * Aucune URL ni jeton n'est jamais stocké ici.
 */
import { useCallback, useSyncExternalStore } from "react";
import type { SyncReport } from "@/lib/hyperplanning";

const STORAGE_KEY = "lifeos:last-sync-report:v1";
const SYNC_EVENT = "lifeos:sync-report-updated";

let cachedRaw: string | null | undefined = undefined;
let cachedParsed: SyncReport | null = null;

function readSnapshot(): SyncReport | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === cachedRaw) return cachedParsed;
    cachedRaw = raw;
    cachedParsed = raw ? (JSON.parse(raw) as SyncReport) : null;
    return cachedParsed;
  } catch {
    return null;
  }
}

function getServerSnapshot(): SyncReport | null {
  return null;
}

function subscribe(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = () => callback();
  const storageHandler = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY) {
      cachedRaw = undefined;
      callback();
    }
  };
  window.addEventListener(SYNC_EVENT, handler);
  window.addEventListener("storage", storageHandler);
  return () => {
    window.removeEventListener(SYNC_EVENT, handler);
    window.removeEventListener("storage", storageHandler);
  };
}

export function saveLastSyncReport(report: SyncReport): void {
  if (typeof window === "undefined") return;
  try {
    const safeReport: SyncReport = {
      eventsInFeed: report.eventsInFeed,
      upcoming: report.upcoming,
      created: report.created,
      updated: report.updated,
      unchanged: report.unchanged,
      deleted: report.deleted,
      skipped: report.skipped,
      skippedCount: report.skippedCount,
      lastSyncAt: report.lastSyncAt,
    };
    const raw = JSON.stringify(safeReport);
    window.localStorage.setItem(STORAGE_KEY, raw);
    cachedRaw = raw;
    cachedParsed = safeReport;
    window.dispatchEvent(new Event(SYNC_EVENT));
  } catch {
    // Stockage local indisponible : on ignore silencieusement.
  }
}

export function useLastSyncReport(): [SyncReport | null, (report: SyncReport) => void] {
  const report = useSyncExternalStore(subscribe, readSnapshot, getServerSnapshot);
  const update = useCallback((next: SyncReport) => {
    saveLastSyncReport(next);
  }, []);
  return [report, update];
}
