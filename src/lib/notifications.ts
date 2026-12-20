"use client";

/**
 * Helpers pour les notifications navigateur (Web Notifications API).
 */
const ENABLED_KEY = "lifeos:notifications-enabled:v1";
const SENT_KEY = "lifeos:notifications-sent:v1";

export type NotificationStatus = "unsupported" | "default" | "granted" | "denied";

export function getNotificationPermission(): NotificationStatus {
  if (typeof window === "undefined" || !("Notification" in window)) {
    return "unsupported";
  }
  return Notification.permission;
}

export function getNotificationsEnabled(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(ENABLED_KEY) === "true";
  } catch {
    return false;
  }
}

export function setNotificationsEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ENABLED_KEY, enabled ? "true" : "false");
  } catch {
    // ignore
  }
}

export function wasReminderNotified(key: string): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(SENT_KEY);
    if (!raw) return false;
    const list = JSON.parse(raw) as string[];
    return Array.isArray(list) && list.includes(key);
  } catch {
    return false;
  }
}

export function markReminderNotified(key: string): void {
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(SENT_KEY);
    const list = raw ? (JSON.parse(raw) as string[]) : [];
    const next = Array.isArray(list) ? list : [];
    if (!next.includes(key)) {
      next.push(key);
      // Garde les 100 derniers rappels envoyés.
      window.localStorage.setItem(SENT_KEY, JSON.stringify(next.slice(-100)));
    }
  } catch {
    // ignore
  }
}

export function sendBrowserNotification(title: string, body: string, tag?: string): boolean {
  if (getNotificationPermission() !== "granted") return false;
  try {
    new Notification(title, {
      body,
      tag,
      silent: false,
    });
    return true;
  } catch {
    return false;
  }
}
