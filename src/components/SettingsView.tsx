"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import type { TodayBrief } from "@/lib/brief";
import { api, ApiClientError, type ApiSettings, type SyncMode } from "@/lib/api-client";
import {
  DEFAULT_TIMEZONE,
  formatDuration,
  formatInstant,
  formatInstantTime,
  maskHyperplanningUrl,
} from "@/lib/format";
import {
  getNotificationPermission,
  getNotificationsEnabled,
  sendBrowserNotification,
  setNotificationsEnabled,
  type NotificationStatus,
} from "@/lib/notifications";
import { useLastSyncReport } from "@/lib/sync-store";
import {
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  RefreshCwIcon,
  TrashIcon,
} from "@/components/icons";

const PREP_OPTIONS = [30, 45, 60, 75, 90, 120, 150] as const;
const emptySubscribe = () => () => {};

export function SettingsView() {
  const [settings, setSettings] = useState<ApiSettings | null>(null);
  const [brief, setBrief] = useState<TodayBrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Hyperplanning form (le jeton n'est jamais prérempli ni loggé en clair)
  const [urlInput, setUrlInput] = useState("");
  const [showUrl, setShowUrl] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncSuccess, setSyncSuccess] = useState<string | null>(null);
  const [clearingUrl, setClearingUrl] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);

  // Source de synchro et champs du scraping : `null` = valeur enregistrée (pas encore modifiée).
  const [modeOverride, setModeOverride] = useState<SyncMode | null>(null);
  const [formationInput, setFormationInput] = useState<string | null>(null);
  const [groupInput, setGroupInput] = useState<string | null>(null);
  const [inviteUrlInput, setInviteUrlInput] = useState<string | null>(null);
  const syncMode: SyncMode = modeOverride ?? settings?.syncMode ?? "ics";
  const formation = formationInput ?? settings?.hpFormation ?? "";
  const group = groupInput ?? settings?.hpGroup ?? "";
  const inviteUrl = inviteUrlInput ?? settings?.hpInviteUrl ?? "";

  const [lastSync, setLastSync] = useLastSyncReport();

  // Préparation réveil
  const [savingPrep, setSavingPrep] = useState(false);

  // Notifications navigateur
  const initialNotifStatus = useSyncExternalStore<NotificationStatus>(
    emptySubscribe,
    getNotificationPermission,
    () => "default",
  );
  const initialNotifEnabled = useSyncExternalStore<boolean>(
    emptySubscribe,
    getNotificationsEnabled,
    () => false,
  );
  const [notifStatusOverride, setNotifStatusOverride] = useState<NotificationStatus | null>(null);
  const [notifEnabledOverride, setNotifEnabledOverride] = useState<boolean | null>(null);
  const notifStatus = notifStatusOverride ?? initialNotifStatus;
  const notifEnabled = notifEnabledOverride ?? initialNotifEnabled;
  const setNotifStatus = (s: NotificationStatus) => setNotifStatusOverride(s);
  const setNotifEnabled = (v: boolean) => setNotifEnabledOverride(v);
  const [notifMessage, setNotifMessage] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [settingsData, briefData] = await Promise.all([
        api.getSettings(),
        api.getTodayBrief(),
      ]);
      setError(null);
      setSettings(settingsData);
      setBrief(briefData);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.getSettings(), api.getTodayBrief()])
      .then(([settingsData, briefData]) => {
        if (!active) return;
        setError(null);
        setSettings(settingsData);
        setBrief(briefData);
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

  const handleSync = async (e: FormEvent) => {
    e.preventDefault();
    setSyncError(null);
    setSyncSuccess(null);

    const trimmed = urlInput.trim();
    if (syncMode === "ics" && !trimmed && !settings?.hyperplanningUrl) {
      setSyncError("URL Hyperplanning requise.");
      return;
    }
    if (syncMode === "scrape" && (!formation.trim() || !group.trim())) {
      setSyncError("Formation et groupe requis.");
      return;
    }

    setSyncing(true);
    try {
      // `save: true` enregistre aussi le mode choisi, utilisé ensuite par `npm run hp:sync`.
      const report =
        syncMode === "scrape"
          ? await api.syncHyperplanning({
              mode: "scrape",
              formation: formation.trim(),
              group: group.trim(),
              ...(inviteUrl.trim() ? { inviteUrl: inviteUrl.trim() } : {}),
              save: true,
            })
          : await api.syncHyperplanning({
              mode: "ics",
              ...(trimmed ? { url: trimmed } : {}),
              save: true,
            });

      setLastSync(report);
      if (trimmed) setUrlInput("");
      setShowUrl(false);
      setModeOverride(null);
      setFormationInput(null);
      setGroupInput(null);
      setInviteUrlInput(null);

      const [nextSettings, nextBrief] = await Promise.all([
        api.getSettings(),
        api.getTodayBrief(),
      ]);
      setSettings(nextSettings);
      setBrief(nextBrief);

      setSyncSuccess(`+${report.created} · ~${report.updated} · -${report.deleted}`);
    } catch (err) {
      setSyncError(err instanceof ApiClientError ? err.message : "Échec de synchronisation.");
    } finally {
      setSyncing(false);
    }
  };

  const handleClearUrl = async () => {
    setClearingUrl(true);
    setSyncError(null);
    setSyncSuccess(null);
    try {
      const next = await api.patchSettings({ hyperplanningUrl: null });
      setSettings(next);
      setUrlInput("");
      setSyncSuccess("URL effacée.");
    } catch (err) {
      setSyncError(err instanceof ApiClientError ? err.message : "Suppression impossible.");
    } finally {
      setClearingUrl(false);
    }
  };

  const handlePrepChange = async (minutes: number) => {
    setSavingPrep(true);
    try {
      const next = await api.patchSettings({ prepMinutesBeforeFirstEvent: minutes });
      setSettings(next);
      const nextBrief = await api.getTodayBrief();
      setBrief(nextBrief);
    } catch {
      // ignore
    } finally {
      setSavingPrep(false);
    }
  };

  const handleRequestNotifications = async () => {
    setNotifMessage(null);
    if (typeof window === "undefined" || !("Notification" in window)) {
      setNotifStatus("unsupported");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotifStatus(permission);
      if (permission === "granted") {
        setNotificationsEnabled(true);
        setNotifEnabled(true);
        setNotifMessage("Autorisées.");
      } else if (permission === "denied") {
        setNotifMessage("Bloquées dans le navigateur.");
      }
    } catch {
      setNotifMessage("Autorisation impossible.");
    }
  };

  const handleToggleNotifEnabled = () => {
    const next = !notifEnabled;
    setNotifEnabled(next);
    setNotificationsEnabled(next);
  };

  const handleTestNotification = () => {
    setNotifMessage(null);
    if (notifStatus !== "granted") {
      setNotifMessage("Autorisation requise.");
      return;
    }
    const ok = sendBrowserNotification(
      "LifeOS",
      "Test de notification.",
      "lifeos-test",
    );
    setNotifMessage(ok ? "Envoyée." : "Échec d'envoi.");
  };

  const handleRemoveReminder = async (blockId: number) => {
    try {
      await api.patchBlock(blockId, { reminderMinutesBefore: null });
      const nextBrief = await api.getTodayBrief();
      setBrief(nextBrief);
    } catch {
      // ignore
    }
  };

  const maskedUrl = maskHyperplanningUrl(settings?.hyperplanningUrl ?? null);
  const timeZone = brief?.timeZone ?? DEFAULT_TIMEZONE;

  return (
    <div className="space-y-10">
      <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
        Réglages
      </h1>

      {loading ? (
        <div className="space-y-6">
          <div className="h-48 animate-pulse rounded-lg border border-[#EAEAEA] bg-white" />
          <div className="h-32 animate-pulse rounded-lg border border-[#EAEAEA] bg-white" />
        </div>
      ) : error || !settings ? (
        <div className="rounded-lg border border-[#EAEAEA] bg-white px-6 py-10 text-center">
          <p className="text-[13px] text-[#666666]">{error ?? "Indisponible."}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-4 rounded-md bg-[#18181B] px-3.5 py-1.5 text-[13px] font-medium text-white"
          >
            Réessayer
          </button>
        </div>
      ) : (
        <div className="space-y-10">
          {/* 1. Hyperplanning */}
          <section className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#999999]">
                Hyperplanning
              </h2>
              {settings.lastSyncAt && (
                <span className="font-mono text-[11px] text-[#999999] tabular-nums">
                  {formatInstant(settings.lastSyncAt, timeZone)}
                </span>
              )}
            </div>

            <form
              onSubmit={handleSync}
              className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white"
            >
              {/* Source */}
              <div className="flex items-center gap-5 px-4 py-3 text-[13px]" role="radiogroup" aria-label="Source">
                {(
                  [
                    { value: "ics", label: "Flux .ics" },
                    { value: "scrape", label: "Espace invités" },
                  ] as const
                ).map((option) => {
                  const active = syncMode === option.value;
                  return (
                    <button
                      key={option.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => {
                        setModeOverride(option.value);
                        setSyncError(null);
                        setSyncSuccess(null);
                      }}
                      className={`pb-0.5 transition-colors duration-150 ${
                        active
                          ? "border-b border-[#0F766E] font-medium text-[#111111]"
                          : "border-b border-transparent text-[#999999] hover:text-[#666666]"
                      }`}
                    >
                      {option.label}
                    </button>
                  );
                })}
              </div>

              {/* Champs */}
              <div className="space-y-3 px-4 py-4">
                {syncMode === "ics" ? (
                  <>
                    {maskedUrl && (
                      <div className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="min-w-0 truncate font-mono text-[#666666]">
                          {maskedUrl}
                        </span>
                        <button
                          type="button"
                          onClick={handleClearUrl}
                          disabled={clearingUrl || syncing}
                          className="inline-flex shrink-0 items-center gap-1 text-[#999999] transition-colors duration-150 hover:text-[#B91C1C] disabled:opacity-50"
                          aria-label="Effacer l'URL"
                        >
                          <TrashIcon size={12} />
                          Effacer
                        </button>
                      </div>
                    )}

                    <div className="relative">
                      <input
                        id="hp-url"
                        type={showUrl ? "text" : "password"}
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        placeholder={maskedUrl ? "Nouvelle URL .ics" : "https://… / webcal://…"}
                        autoComplete="off"
                        spellCheck={false}
                        aria-label="URL du flux Hyperplanning"
                        className="w-full rounded-md border border-[#EAEAEA] bg-white py-2 pl-3 pr-10 font-mono text-[12px] text-[#111111] placeholder:font-sans placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowUrl((prev) => !prev)}
                        className="absolute inset-y-0 right-1 my-auto flex h-7 w-7 items-center justify-center rounded text-[#999999] transition-colors duration-150 hover:text-[#111111]"
                        aria-label={showUrl ? "Masquer" : "Afficher"}
                      >
                        {showUrl ? <EyeOffIcon size={14} /> : <EyeIcon size={14} />}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="hp-formation" className="block text-[12px] text-[#666666]">
                          Formation
                        </label>
                        <input
                          id="hp-formation"
                          type="text"
                          value={formation}
                          onChange={(e) => setFormationInput(e.target.value)}
                          placeholder="Ex. : BUT2 INFORMATIQUE …"
                          autoComplete="off"
                          spellCheck={false}
                          className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
                        />
                      </div>
                      <div>
                        <label htmlFor="hp-group" className="block text-[12px] text-[#666666]">
                          Groupe
                        </label>
                        <input
                          id="hp-group"
                          type="text"
                          value={group}
                          onChange={(e) => setGroupInput(e.target.value)}
                          placeholder="Ex. : groupe de TD"
                          autoComplete="off"
                          spellCheck={false}
                          className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 text-[13px] text-[#111111] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
                        />
                      </div>
                    </div>
                    <div>
                      <label htmlFor="hp-invite-url" className="block text-[12px] text-[#666666]">
                        URL espace invités
                      </label>
                      <input
                        id="hp-invite-url"
                        type="url"
                        value={inviteUrl}
                        onChange={(e) => setInviteUrlInput(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        className="mt-1 w-full rounded-md border border-[#EAEAEA] bg-white px-3 py-2 font-mono text-[12px] text-[#111111] focus:border-[#18181B] focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {syncError && <p className="text-[12px] text-[#B91C1C]">{syncError}</p>}
                {syncSuccess && (
                  <p className="font-mono text-[12px] text-[#0F766E] tabular-nums">{syncSuccess}</p>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={syncing}
                    className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#18181B] px-3.5 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111] disabled:opacity-50"
                  >
                    <RefreshCwIcon size={13} className={syncing ? "animate-spin" : ""} />
                    {syncing
                      ? "Synchronisation…"
                      : syncMode === "scrape" || urlInput.trim() || !maskedUrl
                        ? "Enregistrer & synchroniser"
                        : "Synchroniser"}
                  </button>
                  {lastSync && (
                    <Link
                      href="/agenda"
                      className="text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
                    >
                      Agenda
                    </Link>
                  )}
                </div>
              </div>

              {/* Résumé de la dernière synchro */}
              {lastSync && (
                <div className="px-4 py-3">
                  <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
                    <SummaryItem label="Importés" value={lastSync.created} />
                    <SummaryItem label="Mis à jour" value={lastSync.updated} />
                    <SummaryItem label="Inchangés" value={lastSync.unchanged} />
                    <SummaryItem label="Supprimés" value={lastSync.deleted} />
                    <SummaryItem label="Ignorés" value={lastSync.skippedCount} />
                  </div>

                  {lastSync.skippedCount > 0 && (
                    <div className="mt-3 border-t border-[#F0F0F0] pt-2">
                      <button
                        type="button"
                        onClick={() => setShowSkipped((prev) => !prev)}
                        className="flex w-full items-center justify-between py-1 text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111]"
                      >
                        <span className="tabular-nums">Ignorés ({lastSync.skippedCount})</span>
                        <ChevronDownIcon
                          size={13}
                          className={`transition-transform duration-150 ${showSkipped ? "rotate-180" : ""}`}
                        />
                      </button>
                      {showSkipped && lastSync.skipped.length > 0 && (
                        <ul className="mt-1 divide-y divide-[#F0F0F0] text-[12px]">
                          {lastSync.skipped.map((item, idx) => (
                            <li
                              key={`${item.uid ?? "no-uid"}-${idx}`}
                              className="flex items-baseline justify-between gap-4 py-1.5"
                            >
                              <span className="truncate text-[#111111]">{item.summary}</span>
                              <span className="shrink-0 text-[#999999]">{item.reason}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </form>
          </section>

          {/* 2. Préparation réveil */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#999999]">
                Préparation
              </h2>
              <span className="font-mono text-[12px] text-[#111111] tabular-nums">
                {formatDuration(settings.prepMinutesBeforeFirstEvent)}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5 rounded-lg border border-[#EAEAEA] bg-white p-3">
              {PREP_OPTIONS.map((minutes) => {
                const active = settings.prepMinutesBeforeFirstEvent === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    disabled={savingPrep}
                    onClick={() => handlePrepChange(minutes)}
                    className={`rounded-md border px-2.5 py-1 text-[12px] tabular-nums transition-colors duration-150 ${
                      active
                        ? "border-[#18181B] bg-[#18181B] font-medium text-white"
                        : "border-[#EAEAEA] bg-white text-[#666666] hover:text-[#111111]"
                    }`}
                  >
                    {formatDuration(minutes)}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Notifications & Rappels */}
          <section className="space-y-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[12px] font-medium uppercase tracking-wider text-[#999999]">
                Rappels
              </h2>
              <span className="text-[12px] text-[#666666]">
                {NOTIFICATION_STATUS_LABEL[notifStatus]}
              </span>
            </div>

            <div className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
              <div className="flex flex-wrap items-center gap-2.5 px-4 py-3">
                {notifStatus !== "granted" && notifStatus !== "unsupported" && (
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="rounded-md bg-[#18181B] px-3 py-1.5 text-[12px] font-medium text-white transition-colors duration-150 hover:bg-[#111111]"
                  >
                    Autoriser
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleTestNotification}
                  disabled={notifStatus === "unsupported"}
                  className="rounded-md border border-[#EAEAEA] bg-white px-3 py-1.5 text-[12px] text-[#666666] transition-colors duration-150 hover:text-[#111111] disabled:opacity-40"
                >
                  Tester
                </button>

                {notifStatus === "granted" && (
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-[12px] text-[#666666]">
                    <input
                      type="checkbox"
                      checked={notifEnabled}
                      onChange={handleToggleNotifEnabled}
                      className="h-3.5 w-3.5 rounded border-[#EAEAEA] accent-[#18181B]"
                    />
                    Actives
                  </label>
                )}

                {notifMessage && (
                  <span className="w-full text-[12px] text-[#666666]">{notifMessage}</span>
                )}
              </div>

              {!brief || brief.upcomingReminders.length === 0 ? (
                <p className="px-4 py-5 text-center text-[13px] text-[#999999]">—</p>
              ) : (
                <ul className="divide-y divide-[#F0F0F0]">
                  {brief.upcomingReminders.map((reminder) => (
                    <li
                      key={reminder.block.id}
                      className="flex items-center gap-3 px-4 py-2.5"
                    >
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          reminder.due ? "bg-[#0F766E]" : "bg-[#CCCCCC]"
                        }`}
                      />
                      <span className="min-w-0 flex-1 truncate text-[13px] text-[#111111]">
                        {reminder.block.title}
                      </span>
                      <span className="shrink-0 font-mono text-[12px] text-[#999999] tabular-nums">
                        {reminder.due
                          ? "Maintenant"
                          : formatInstantTime(reminder.remindAt, timeZone)}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleRemoveReminder(reminder.block.id)}
                        className="shrink-0 text-[12px] text-[#999999] transition-colors duration-150 hover:text-[#111111]"
                      >
                        Retirer
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

const NOTIFICATION_STATUS_LABEL: Record<NotificationStatus, string> = {
  granted: "Autorisées",
  denied: "Bloquées",
  default: "À autoriser",
  unsupported: "Indisponibles",
};

function SummaryItem({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-[11px] text-[#999999]">{label}</p>
      <p className="font-mono text-[15px] font-medium text-[#111111] tabular-nums">{value}</p>
    </div>
  );
}
