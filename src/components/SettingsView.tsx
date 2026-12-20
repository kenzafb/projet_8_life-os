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
  formatReminderLead,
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
  AlarmClockIcon,
  AlertCircleIcon,
  BellIcon,
  CheckIcon,
  ChevronDownIcon,
  EyeIcon,
  EyeOffIcon,
  InfoIcon,
  MapPinIcon,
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
  const [showSkipped, setShowSkipped] = useState(true);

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
      setError(err instanceof ApiClientError ? err.message : "Impossible de charger les réglages.");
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
        setError(err instanceof ApiClientError ? err.message : "Impossible de charger les réglages.");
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
      setSyncError("Collez votre URL Hyperplanning (.ics ou webcal://).");
      return;
    }
    if (syncMode === "scrape" && (!formation.trim() || !group.trim())) {
      setSyncError("Renseignez la formation et le groupe tels qu'affichés sur Hyperplanning.");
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
          : await api.syncHyperplanning({ mode: "ics", ...(trimmed ? { url: trimmed } : {}), save: true });

      setLastSync(report);
      // Efface le champ après enregistrement pour ne pas laisser le jeton à l'écran.
      if (trimmed) setUrlInput("");
      setShowUrl(false);
      // Les valeurs enregistrées font foi désormais.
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

      setSyncSuccess(
        `Synchronisation terminée : ${report.created} importé${report.created > 1 ? "s" : ""}, ${report.updated} mis à jour, ${report.deleted} supprimé${report.deleted > 1 ? "s" : ""}.`,
      );
    } catch (err) {
      setSyncError(
        err instanceof ApiClientError ? err.message : "La synchronisation Hyperplanning a échoué.",
      );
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
      setSyncSuccess("URL Hyperplanning effacée. Vos cours déjà importés restent dans l'agenda.");
    } catch (err) {
      setSyncError(err instanceof ApiClientError ? err.message : "Impossible d'effacer l'URL.");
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
        setNotifMessage("Notifications activées dans ce navigateur.");
      } else if (permission === "denied") {
        setNotifMessage("Notifications bloquées par le navigateur. Autorisez-les dans les réglages du site.");
      }
    } catch {
      setNotifMessage("Impossible de demander l'autorisation de notification.");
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
      setNotifMessage("Autorisez d'abord les notifications pour envoyer un test.");
      return;
    }
    const ok = sendBrowserNotification(
      "LifeOS · Test de rappel",
      "Les notifications fonctionnent correctement sur cet appareil.",
      "lifeos-test",
    );
    setNotifMessage(
      ok
        ? "Notification test envoyée."
        : "Le navigateur n'a pas pu afficher la notification.",
    );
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
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-[26px]">
          Rappels &amp; Réglages
        </h1>
        <p className="mt-1 text-sm text-zinc-500">
          Synchronisation Hyperplanning, préparation matinale et notifications.
        </p>
      </div>

      {loading ? (
        <div className="space-y-5">
          <div className="h-60 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
          <div className="h-52 animate-pulse rounded-2xl border border-zinc-200/70 bg-white" />
        </div>
      ) : error || !settings ? (
        <div className="rounded-2xl border border-rose-200 bg-white p-6 text-center">
          <AlertCircleIcon size={20} className="mx-auto text-rose-500" />
          <p className="mt-2 text-sm text-zinc-800">{error ?? "Réglages indisponibles."}</p>
          <button
            type="button"
            onClick={loadData}
            className="mt-3 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white"
          >
            Réessayer
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Synchronisation Hyperplanning */}
          <section className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
              <div>
                <h2 className="text-base font-semibold tracking-tight text-zinc-900">
                  Synchronisation Hyperplanning
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500">
                  Importe vos cours à venir depuis un flux iCal ou, à défaut, depuis l&apos;espace invités.
                </p>
              </div>
              {settings.lastSyncAt && (
                <span className="rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] text-zinc-600 tabular-nums">
                  Dernière synchro : {formatInstant(settings.lastSyncAt, timeZone)}
                </span>
              )}
            </div>

            <form onSubmit={handleSync} className="space-y-4 p-5">
              <div
                role="radiogroup"
                aria-label="Source des cours"
                className="grid grid-cols-2 gap-1 rounded-xl border border-zinc-200 bg-zinc-50 p-1"
              >
                {(
                  [
                    { value: "ics", label: "Flux .ics", hint: "URL iCal privée" },
                    { value: "scrape", label: "Espace invités", hint: "Formation + groupe" },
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
                      className={`rounded-lg px-3 py-2 text-left transition-colors ${
                        active ? "bg-white shadow-sm ring-1 ring-zinc-200" : "text-zinc-500 hover:text-zinc-800"
                      }`}
                    >
                      <span className={`block text-xs font-medium ${active ? "text-zinc-900" : ""}`}>
                        {option.label}
                      </span>
                      <span className="block text-[11px] text-zinc-400">{option.hint}</span>
                    </button>
                  );
                })}
              </div>

              {syncMode === "ics" ? (
                <>
                  {maskedUrl && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-stone-200/80 bg-stone-50/70 px-3.5 py-2.5 text-xs">
                      <div className="min-w-0">
                        <span className="text-stone-500">Flux enregistré : </span>
                        <span className="font-mono text-stone-800 break-all">{maskedUrl}</span>
                        <span className="ml-2 text-[11px] text-stone-400">(jeton masqué)</span>
                      </div>
                      <button
                        type="button"
                        onClick={handleClearUrl}
                        disabled={clearingUrl || syncing}
                        className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-rose-600 hover:bg-rose-50 disabled:opacity-50"
                      >
                        <TrashIcon size={12} />
                        Effacer
                      </button>
                    </div>
                  )}

                  <div>
                    <label htmlFor="hp-url" className="block text-xs font-medium text-zinc-600">
                      {maskedUrl
                        ? "Remplacer l'URL Hyperplanning (facultatif)"
                        : "URL du flux Hyperplanning (.ics)"}
                    </label>
                    <div className="relative mt-1.5">
                      <input
                        id="hp-url"
                        type={showUrl ? "text" : "password"}
                        value={urlInput}
                        onChange={(e) => setUrlInput(e.target.value)}
                        placeholder={
                          maskedUrl
                            ? "Coller une nouvelle URL pour remplacer le flux actuel"
                            : "https://…/ics ou webcal://…"
                        }
                        autoComplete="off"
                        spellCheck={false}
                        className="w-full rounded-xl border border-zinc-200 bg-white py-2.5 pl-3.5 pr-11 font-mono text-xs text-zinc-900 placeholder:font-sans placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setShowUrl((prev) => !prev)}
                        className="absolute inset-y-0 right-1.5 my-auto flex h-8 w-8 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
                        aria-label={showUrl ? "Masquer l'URL" : "Afficher l'URL"}
                      >
                        {showUrl ? <EyeOffIcon size={15} /> : <EyeIcon size={15} />}
                      </button>
                    </div>
                    <p className="mt-1.5 text-[11px] text-zinc-400">
                      Le jeton privé de votre flux reste stocké localement en SQLite et n&apos;est jamais
                      réaffiché en clair ni journalisé.
                    </p>
                  </div>
                </>
              ) : (
                <div className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <label htmlFor="hp-formation" className="block text-xs font-medium text-zinc-600">
                        Formation
                      </label>
                      <input
                        id="hp-formation"
                        type="text"
                        value={formation}
                        onChange={(e) => setFormationInput(e.target.value)}
                        placeholder="BUT2 INFORMATIQUE pa. RACDV"
                        autoComplete="off"
                        spellCheck={false}
                        className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="hp-group" className="block text-xs font-medium text-zinc-600">
                        Groupe
                      </label>
                      <input
                        id="hp-group"
                        type="text"
                        value={group}
                        onChange={(e) => setGroupInput(e.target.value)}
                        placeholder="Dennis"
                        autoComplete="off"
                        spellCheck={false}
                        className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="hp-invite-url" className="block text-xs font-medium text-zinc-600">
                      Adresse de l&apos;espace invités
                    </label>
                    <input
                      id="hp-invite-url"
                      type="url"
                      value={inviteUrl}
                      onChange={(e) => setInviteUrlInput(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      className="mt-1.5 w-full rounded-xl border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>
                  <p className="text-[11px] leading-relaxed text-zinc-400">
                    Les noms doivent être écrits exactement comme sur Hyperplanning. Un navigateur local lit la
                    semaine en cours et les deux suivantes (environ 10 à 30 s). Pour une synchro automatique,
                    planifiez <code className="font-mono">npm run hp:sync</code> (cron ou timer systemd).
                  </p>
                </div>
              )}

              {syncError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700">
                  <AlertCircleIcon size={14} className="mt-0.5 shrink-0" />
                  <span>{syncError}</span>
                </div>
              )}

              {syncSuccess && (
                <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/70 px-3.5 py-2.5 text-xs text-emerald-900">
                  <CheckIcon size={14} className="shrink-0 text-emerald-600" />
                  <span>{syncSuccess}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={syncing}
                  className="inline-flex h-10 items-center gap-2 rounded-xl bg-zinc-900 px-4 text-sm font-medium text-white transition-colors hover:bg-zinc-800 disabled:opacity-50"
                >
                  <RefreshCwIcon size={15} className={syncing ? "animate-spin" : ""} />
                  {syncing
                    ? syncMode === "scrape"
                      ? "Lecture d'Hyperplanning…"
                      : "Synchronisation…"
                    : syncMode === "scrape"
                      ? "Enregistrer & synchroniser"
                      : urlInput.trim() || !maskedUrl
                        ? "Enregistrer & synchroniser"
                        : "Synchroniser maintenant"}
                </button>
                {lastSync && (
                  <Link
                    href="/agenda"
                    className="rounded-xl border border-zinc-200 bg-white px-4 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50"
                  >
                    Ouvrir l&apos;agenda
                  </Link>
                )}
              </div>

              {/* Résumé du dernier rapport de synchronisation */}
              {lastSync && (
                <div className="space-y-3 border-t border-zinc-100 pt-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                      Dernier résumé
                    </h3>
                    <span className="text-[11px] text-zinc-400 tabular-nums">
                      {formatInstant(lastSync.lastSyncAt, timeZone)} · {lastSync.eventsInFeed} lus à la source
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-5">
                    <SummaryStat label="Importés" value={lastSync.created} tone="sky" />
                    <SummaryStat label="Mis à jour" value={lastSync.updated} tone="amber" />
                    <SummaryStat label="Inchangés" value={lastSync.unchanged} tone="zinc" />
                    <SummaryStat label="Supprimés" value={lastSync.deleted} tone="rose" />
                    <SummaryStat label="Ignorés" value={lastSync.skippedCount} tone="stone" />
                  </div>

                  {lastSync.skippedCount > 0 && (
                    <div className="rounded-xl border border-stone-200/80 bg-stone-50/60">
                      <button
                        type="button"
                        onClick={() => setShowSkipped((prev) => !prev)}
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-left text-xs text-stone-700"
                      >
                        <span className="inline-flex items-center gap-1.5 font-medium">
                          <InfoIcon size={13} className="text-stone-400" />
                          Événements ignorés ({lastSync.skippedCount})
                        </span>
                        <ChevronDownIcon
                          size={14}
                          className={`text-stone-400 transition-transform ${
                            showSkipped ? "rotate-180" : ""
                          }`}
                        />
                      </button>
                      {showSkipped && lastSync.skipped.length > 0 && (
                        <ul className="space-y-1.5 border-t border-stone-200/70 p-3 text-xs">
                          {lastSync.skipped.map((item, idx) => (
                            <li
                              key={`${item.uid ?? "no-uid"}-${idx}`}
                              className="flex flex-wrap items-baseline justify-between gap-2 rounded-lg bg-white px-3 py-1.5 ring-1 ring-stone-200/60"
                            >
                              <span className="font-medium text-stone-800">{item.summary}</span>
                              <span className="text-stone-500">{item.reason}</span>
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

          {/* 2. Délai de préparation (réveil) */}
          <section className="rounded-2xl border border-zinc-200/80 bg-white p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-amber-50 text-amber-700 ring-1 ring-amber-200/70">
                  <AlarmClockIcon size={16} />
                </span>
                <div>
                  <h2 className="text-sm font-semibold text-zinc-900">
                    Temps de préparation avant le 1er événement
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Utilisé pour calculer l&apos;heure de réveil conseillée dans le Cockpit.
                  </p>
                </div>
              </div>
              <span className="font-mono text-sm font-semibold text-zinc-900 tabular-nums">
                {formatDuration(settings.prepMinutesBeforeFirstEvent)}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-1.5">
              {PREP_OPTIONS.map((minutes) => {
                const active = settings.prepMinutesBeforeFirstEvent === minutes;
                return (
                  <button
                    key={minutes}
                    type="button"
                    disabled={savingPrep}
                    onClick={() => handlePrepChange(minutes)}
                    className={`rounded-xl border px-3 py-1.5 text-xs tabular-nums transition-colors ${
                      active
                        ? "border-zinc-900 bg-zinc-900 font-medium text-white"
                        : "border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50"
                    }`}
                  >
                    {formatDuration(minutes)}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3. Rappels navigateur (Web Notifications API) */}
          <section className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
            <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-100 px-5 py-4">
              <div className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-zinc-100 text-zinc-700">
                  <BellIcon size={16} />
                </span>
                <div>
                  <h2 className="text-base font-semibold tracking-tight text-zinc-900">
                    Rappels navigateur
                  </h2>
                  <p className="text-xs text-zinc-500">
                    Notifications Web locales lorsque LifeOS est ouvert.
                  </p>
                </div>
              </div>

              <NotificationBadge status={notifStatus} />
            </div>

            <div className="space-y-4 p-5">
              <div className="flex flex-wrap items-center gap-2.5">
                {notifStatus !== "granted" && notifStatus !== "unsupported" && (
                  <button
                    type="button"
                    onClick={handleRequestNotifications}
                    className="rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white hover:bg-zinc-800"
                  >
                    Autoriser les notifications
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleTestNotification}
                  disabled={notifStatus === "unsupported"}
                  className="rounded-xl border border-zinc-200 bg-white px-4 py-2 text-xs font-medium text-zinc-800 hover:bg-zinc-50 disabled:opacity-50"
                >
                  Envoyer une notification test
                </button>

                {notifStatus === "granted" && (
                  <label className="ml-auto inline-flex cursor-pointer items-center gap-2 text-xs text-zinc-700">
                    <input
                      type="checkbox"
                      checked={notifEnabled}
                      onChange={handleToggleNotifEnabled}
                      className="h-4 w-4 rounded border-zinc-300 accent-zinc-900"
                    />
                    Alertes automatiques actives
                  </label>
                )}
              </div>

              {notifMessage && (
                <p className="rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs text-zinc-700">
                  {notifMessage}
                </p>
              )}

              {/* Liste des rappels à venir */}
              <div className="border-t border-zinc-100 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Rappels à venir (&lt; 24 h)
                </h3>

                {!brief || brief.upcomingReminders.length === 0 ? (
                  <p className="mt-3 rounded-xl border border-dashed border-zinc-200 bg-zinc-50/60 px-4 py-6 text-center text-xs text-zinc-500">
                    Aucun rappel imminent. Vous pouvez ajouter un rappel sur n&apos;importe quel bloc
                    dans l&apos;agenda.
                  </p>
                ) : (
                  <ul className="mt-3 divide-y divide-zinc-100 rounded-xl border border-zinc-200/80 bg-[#FAFAFA]/60">
                    {brief.upcomingReminders.map((reminder) => (
                      <li
                        key={reminder.block.id}
                        className="flex items-start justify-between gap-3 px-4 py-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                                reminder.due
                                  ? "bg-amber-200/70 text-amber-900"
                                  : "bg-zinc-200/70 text-zinc-700"
                              }`}
                            >
                              {reminder.due
                                ? "Maintenant"
                                : `À ${formatInstantTime(reminder.remindAt, timeZone)}`}
                            </span>
                            <span className="text-[11px] text-zinc-500 tabular-nums">
                              Début {reminder.block.startTime}
                            </span>
                            {reminder.block.reminderMinutesBefore !== null && (
                              <span className="text-[11px] text-zinc-400">
                                ({formatReminderLead(reminder.block.reminderMinutesBefore)})
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm font-medium text-zinc-900">
                            {reminder.block.title}
                          </p>
                          {reminder.block.location && (
                            <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-zinc-500">
                              <MapPinIcon size={11} />
                              {reminder.block.location}
                            </p>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => handleRemoveReminder(reminder.block.id)}
                          className="shrink-0 rounded-lg px-2 py-1 text-xs text-zinc-400 hover:bg-zinc-200/60 hover:text-zinc-700"
                          title="Retirer ce rappel"
                        >
                          Retirer
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function SummaryStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "sky" | "amber" | "zinc" | "rose" | "stone";
}) {
  const styles = {
    sky: "bg-sky-50/70 border-sky-200/70 text-sky-900",
    amber: "bg-amber-50/70 border-amber-200/70 text-amber-900",
    zinc: "bg-zinc-50 border-zinc-200/70 text-zinc-800",
    rose: "bg-rose-50/70 border-rose-200/70 text-rose-900",
    stone: "bg-stone-50 border-stone-200/80 text-stone-800",
  }[tone];

  return (
    <div className={`rounded-xl border px-3 py-2.5 ${styles}`}>
      <p className="text-[11px] opacity-75">{label}</p>
      <p className="mt-0.5 font-mono text-lg font-semibold tabular-nums">{value}</p>
    </div>
  );
}

function NotificationBadge({ status }: { status: NotificationStatus }) {
  const config: Record<NotificationStatus, { label: string; className: string }> = {
    granted: {
      label: "Autorisées",
      className: "border-emerald-200 bg-emerald-50 text-emerald-800",
    },
    denied: {
      label: "Bloquées",
      className: "border-rose-200 bg-rose-50 text-rose-700",
    },
    default: {
      label: "À autoriser",
      className: "border-zinc-200 bg-zinc-50 text-zinc-600",
    },
    unsupported: {
      label: "Non supportées",
      className: "border-zinc-200 bg-zinc-50 text-zinc-500",
    },
  };
  const current = config[status];
  return (
    <span className={`rounded-full border px-2.5 py-1 text-[11px] font-medium ${current.className}`}>
      {current.label}
    </span>
  );
}
