"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import { formatDateLong, formatInstantTime, todayCalendar, DEFAULT_TIMEZONE } from "@/lib/format";
import {
  getNotificationPermission,
  getNotificationsEnabled,
  markReminderNotified,
  sendBrowserNotification,
  wasReminderNotified,
} from "@/lib/notifications";
import {
  BellIcon,
  CalendarIcon,
  CheckSquareIcon,
  SunIcon,
} from "@/components/icons";

const NAV_ITEMS = [
  { href: "/", label: "Cockpit", shortLabel: "Cockpit", icon: SunIcon },
  { href: "/agenda", label: "Agenda", shortLabel: "Agenda", icon: CalendarIcon },
  { href: "/devoirs", label: "Devoirs & To-do", shortLabel: "Devoirs", icon: CheckSquareIcon },
  { href: "/reglages", label: "Rappels & Réglages", shortLabel: "Réglages", icon: BellIcon },
] as const;

const emptySubscribe = () => () => {};

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const todayLabel = useSyncExternalStore(
    emptySubscribe,
    () => formatDateLong(todayCalendar(DEFAULT_TIMEZONE), DEFAULT_TIMEZONE),
    () => "",
  );
  const [dueRemindersCount, setDueRemindersCount] = useState(0);

  // Surveillance légère des rappels (badge + notification navigateur si activée).
  useEffect(() => {
    let active = true;

    const checkReminders = async () => {
      try {
        const brief = await api.getTodayBrief();
        if (!active) return;
        const dueList = brief.upcomingReminders.filter((r) => r.due);
        setDueRemindersCount(dueList.length);

        if (getNotificationsEnabled() && getNotificationPermission() === "granted") {
          for (const reminder of dueList) {
            const key = `${reminder.block.id}:${reminder.remindAt}`;
            if (!wasReminderNotified(key)) {
              const startStr = formatInstantTime(reminder.startsAt, brief.timeZone);
              const loc = reminder.block.location ? ` · ${reminder.block.location}` : "";
              const sent = sendBrowserNotification(
                `Rappel · ${reminder.block.title}`,
                `Début à ${startStr}${loc}`,
                `lifeos-reminder-${reminder.block.id}`,
              );
              if (sent) markReminderNotified(key);
            }
          }
        }
      } catch {
        // Silencieux : l'écran principal affiche déjà les erreurs réseau.
      }
    };

    checkReminders();
    const timer = window.setInterval(checkReminders, 60_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [pathname]);

  const isActive = (href: string) =>
    href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-screen bg-[#FAFAFA] text-[#18181B]">
      {/* Barre latérale discrète (desktop) */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-zinc-200/80 bg-[#FFFFFF] px-4 py-6 md:flex">
        <Link href="/" className="flex items-center gap-2.5 px-2.5 py-1">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-stone-900 text-xs font-semibold tracking-tight text-white">
            L
          </span>
          <span className="text-[15px] font-semibold tracking-tight text-zinc-900">LifeOS</span>
        </Link>

        {todayLabel && (
          <p className="mt-2 px-2.5 text-xs text-zinc-500">{todayLabel}</p>
        )}

        <nav aria-label="Navigation principale" className="mt-7 flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            const showDot = item.href === "/reglages" && dueRemindersCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-sm transition-colors ${
                  active
                    ? "bg-stone-100 font-medium text-zinc-900"
                    : "text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    size={17}
                    className={active ? "text-zinc-900" : "text-zinc-400 group-hover:text-zinc-600"}
                  />
                  <span>{item.label}</span>
                </span>
                {showDot && (
                  <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-amber-100 px-1.5 text-[11px] font-medium text-amber-800 tabular-nums">
                    {dueRemindersCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto border-t border-zinc-100 px-2.5 pt-4">
          <p className="text-[11px] text-zinc-400">Fuseau · Europe/Paris</p>
          <p className="mt-0.5 text-[11px] text-zinc-400">Données locales SQLite</p>
        </div>
      </aside>

      {/* En-tête mobile compact */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-zinc-200/70 bg-[#FAFAFA]/90 px-4 py-3 backdrop-blur-md md:hidden">
        <Link href="/" className="flex items-center gap-2">
          <span className="flex h-6 w-6 items-center justify-center rounded-md bg-stone-900 text-[11px] font-semibold text-white">
            L
          </span>
          <span className="text-sm font-semibold tracking-tight text-zinc-900">LifeOS</span>
        </Link>
        {todayLabel && (
          <span className="text-xs text-zinc-500">{todayLabel}</span>
        )}
      </header>

      {/* Contenu principal */}
      <div className="md:pl-60">
        <main className="mx-auto w-full max-w-5xl px-4 pb-24 pt-5 sm:px-6 md:px-10 md:pb-12 md:pt-8">
          {children}
        </main>
      </div>

      {/* Navigation basse mobile */}
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-zinc-200/80 bg-[#FFFFFF]/95 backdrop-blur-md pb-safe md:hidden"
      >
        <div className="mx-auto grid max-w-md grid-cols-4 px-2 pt-1.5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            const showDot = item.href === "/reglages" && dueRemindersCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex flex-col items-center gap-1 rounded-xl py-1.5 text-[11px] transition-colors ${
                  active ? "font-medium text-zinc-900" : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                <span className="relative">
                  <Icon size={20} strokeWidth={active ? 2 : 1.65} />
                  {showDot && (
                    <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white" />
                  )}
                </span>
                <span>{item.shortLabel}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
