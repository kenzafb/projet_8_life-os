/**
 * Client HTTP typé pour l'API locale LifeOS.
 * Ne journalise jamais d'URL ni de jeton privé.
 */
import type { Assignment, DailyBlock, Task } from "@/db/schema";
import type { TodayBrief } from "@/lib/brief";
import type { SyncReport } from "@/lib/hyperplanning";

export type SyncMode = "ics" | "scrape";

export type ApiSettings = {
  hyperplanningUrl: string | null;
  syncMode: SyncMode;
  hpInviteUrl: string;
  hpFormation: string | null;
  hpGroup: string | null;
  prepMinutesBeforeFirstEvent: number;
  lastSyncAt: string | null;
};

export type SyncApiResponse = SyncReport & {
  mode: SyncMode;
  source: "body" | "settings";
};

export class ApiClientError extends Error {
  status: number;
  details?: unknown;
  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.details = details;
  }
}

async function request<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      ...(init?.body ? { "content-type": "application/json" } : {}),
      ...init?.headers,
    },
    cache: "no-store",
  });

  if (response.status === 204) {
    return undefined as T;
  }

  let data: unknown = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const errPayload = data as { error?: { message?: string; details?: unknown } } | null;
    const message = errPayload?.error?.message ?? `Erreur HTTP ${response.status}`;
    throw new ApiClientError(response.status, message, errPayload?.error?.details);
  }

  return data as T;
}

export const api = {
  getTodayBrief: () => request<TodayBrief>("/api/today-brief"),

  getSettings: () => request<ApiSettings>("/api/settings"),
  patchSettings: (body: {
    hyperplanningUrl?: string | null;
    syncMode?: SyncMode;
    hpInviteUrl?: string | null;
    hpFormation?: string | null;
    hpGroup?: string | null;
    prepMinutesBeforeFirstEvent?: number;
  }) =>
    request<ApiSettings>("/api/settings", {
      method: "PATCH",
      body: JSON.stringify(body),
    }),

  syncHyperplanning: (body?: {
    mode?: SyncMode;
    url?: string;
    inviteUrl?: string;
    formation?: string;
    group?: string;
    save?: boolean;
  }) =>
    request<SyncApiResponse>("/api/hyperplanning/sync", {
      method: "POST",
      body: body ? JSON.stringify(body) : JSON.stringify({}),
    }),

  getBlocks: (date?: string) =>
    request<DailyBlock[]>(date ? `/api/daily-blocks?date=${encodeURIComponent(date)}` : "/api/daily-blocks"),
  createBlock: (body: {
    date: string;
    startTime: string;
    endTime: string;
    title: string;
    category: DailyBlock["category"];
    linkedTaskId?: number | null;
    completed?: boolean;
    location?: string | null;
    reminderMinutesBefore?: number | null;
  }) =>
    request<DailyBlock>("/api/daily-blocks", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  patchBlock: (
    id: number,
    body: Partial<{
      date: string;
      startTime: string;
      endTime: string;
      title: string;
      category: DailyBlock["category"];
      linkedTaskId: number | null;
      completed: boolean;
      location: string | null;
      reminderMinutesBefore: number | null;
    }>,
  ) =>
    request<DailyBlock>(`/api/daily-blocks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteBlock: (id: number) => request<void>(`/api/daily-blocks/${id}`, { method: "DELETE" }),

  getTasks: (status?: Task["status"]) =>
    request<Task[]>(status ? `/api/tasks?status=${encodeURIComponent(status)}` : "/api/tasks"),
  createTask: (body: {
    title: string;
    status?: Task["status"];
    priority?: Task["priority"];
    dueDate?: string | null;
    estimatedMinutes?: number | null;
  }) =>
    request<Task>("/api/tasks", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  patchTask: (
    id: number,
    body: Partial<{
      title: string;
      status: Task["status"];
      priority: Task["priority"];
      dueDate: string | null;
      estimatedMinutes: number | null;
    }>,
  ) =>
    request<Task>(`/api/tasks/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteTask: (id: number) => request<void>(`/api/tasks/${id}`, { method: "DELETE" }),

  getAssignments: (status?: Assignment["status"]) =>
    request<Assignment[]>(
      status ? `/api/assignments?status=${encodeURIComponent(status)}` : "/api/assignments",
    ),
  createAssignment: (body: {
    courseName: string;
    title: string;
    description?: string | null;
    deadline: string;
    status?: Assignment["status"];
    gradeTarget?: number | null;
  }) =>
    request<Assignment>("/api/assignments", {
      method: "POST",
      body: JSON.stringify(body),
    }),
  patchAssignment: (
    id: number,
    body: Partial<{
      courseName: string;
      title: string;
      description: string | null;
      deadline: string;
      status: Assignment["status"];
      gradeTarget: number | null;
    }>,
  ) =>
    request<Assignment>(`/api/assignments/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    }),
  deleteAssignment: (id: number) => request<void>(`/api/assignments/${id}`, { method: "DELETE" }),
};
