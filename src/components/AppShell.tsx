"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { api } from "@/lib/api-client";
import { formatDateShort, formatInstantTime, todayCalendar, DEFAULT_TIMEZONE } from "@/lib/format";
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
  { href: "/devoirs", label: "Devoirs", shortLabel: "Devoirs", icon: CheckSquareIcon },
  { href: "/reglages", label: "Réglages", shortLabel: "Réglages", icon: BellIcon },
] as const;

const emptySubscribe = () => () => {};

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const todayLabel = useSyncExternalStore(
    emptySubscribe,
    () => formatDateShort(todayCalendar(DEFAULT_TIMEZONE), DEFAULT_TIMEZONE),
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
    <div className="min-h-screen bg-[#FBFBFB] text-[#111111]">
      {/* Barre latérale desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r border-[#EAEAEA] bg-[#FFFFFF] px-3 py-6 md:flex">
        <Link
          href="/"
          className="flex items-center gap-2 px-2.5 py-1 text-[14px] font-semibold tracking-tight text-[#111111]"
        >
          <span className="h-2 w-2 rounded-full bg-[#0F766E]" aria-hidden="true" />
          <span>LifeOS</span>
        </Link>

        <nav aria-label="Navigation principale" className="mt-7 flex flex-col gap-0.5">
          {NAV_ITEMS.map((item) => {
            const active = isActive(item.href);
            const Icon = item.icon;
            const showDot = item.href === "/reglages" && dueRemindersCount > 0;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`group flex items-center justify-between rounded-md px-2.5 py-2 text-[13px] transition-colors duration-150 ${
                  active
                    ? "bg-[#F4F4F5] font-medium text-[#111111]"
                    : "text-[#666666] hover:bg-[#F7F7F7] hover:text-[#111111]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon
                    size={15}
                    className={
                      active
                        ? "text-[#0F766E]"
                        : "text-[#999999] transition-colors duration-150 group-hover:text-[#666666]"
                    }
                  />
                  <span>{item.label}</span>
                </span>
                {showDot && (
                  <span className="font-mono text-[11px] font-medium text-[#0F766E] tabular-nums">
                    {dueRemindersCount}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        {todayLabel && (
          <div className="mt-auto border-t border-[#F0F0F0] px-2.5 pt-4">
            <p className="text-[11px] text-[#999999] tabular-nums">{todayLabel}</p>
          </div>
        )}
      </aside>

      {/* En-tête mobile */}
      <header className="sticky top-0 z-20 flex items-center justify-between border-b border-[#EAEAEA] bg-[#FBFBFB]/95 px-4 py-3 backdrop-blur-sm md:hidden">
        <Link
          href="/"
          className="flex items-center gap-2 text-[13px] font-semibold tracking-tight text-[#111111]"
        >
          <span className="h-1.5 w-1.5 rounded-full bg-[#0F766E]" aria-hidden="true" />
          <span>LifeOS</span>
        </Link>
        {todayLabel && (
          <span className="text-[12px] text-[#999999] tabular-nums">{todayLabel}</span>
        )}
      </header>

      {/* Contenu principal */}
      <div className="md:pl-56">
        <main className="mx-auto w-full max-w-4xl px-4 pb-24 pt-6 sm:px-8 md:px-10 md:pb-16 md:pt-10">
          {children}
        </main>
      </div>

      {/* Navigation basse mobile */}
      <nav
        aria-label="Navigation mobile"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#EAEAEA] bg-[#FFFFFF]/95 backdrop-blur-sm pb-safe md:hidden"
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
                className={`relative flex flex-col items-center gap-1 py-1.5 text-[11px] transition-colors duration-150 ${
                  active ? "font-medium text-[#111111]" : "text-[#999999] hover:text-[#666666]"
                }`}
              >
                <span className="relative">
                  <Icon
                    size={18}
                    strokeWidth={active ? 2 : 1.6}
                    className={active ? "text-[#0F766E]" : ""}
                  />
                  {showDot && (
                    <span className="absolute -right-1 -top-0.5 h-1.5 w-1.5 rounded-full bg-[#0F766E]" />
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
