"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import type { Assignment, Task } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import {
  DEFAULT_TIMEZONE,
  formatCountdown,
  formatDateRelative,
  formatDuration,
  formatInstant,
  TASK_PRIORITY_META,
  TASK_PRIORITY_VALUES,
  todayCalendar,
} from "@/lib/format";
import {
  CalendarPlusIcon,
  CheckIcon,
  ChevronDownIcon,
  PlusIcon,
  SlidersIcon,
  TrashIcon,
} from "@/components/icons";
import { AssignmentModal } from "@/components/AssignmentModal";
import { BlockModal } from "@/components/BlockModal";
import { PlanAssignmentModal } from "@/components/PlanAssignmentModal";

type MobileTab = "assignments" | "tasks";
type AssignmentSort = "deadline" | "course";
type AssignmentFilter = "open" | "all" | "submitted";

const emptySubscribe = () => () => {};

export function DevoirsTodoView() {
  const today = useSyncExternalStore(
    emptySubscribe,
    () => todayCalendar(DEFAULT_TIMEZONE),
    () => "",
  );
  const [nowMs, setNowMs] = useState(0);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [mobileTab, setMobileTab] = useState<MobileTab>("assignments");

  // Devoirs controls
  const [sortBy, setSortBy] = useState<AssignmentSort>("deadline");
  const [filterBy, setFilterBy] = useState<AssignmentFilter>("open");
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(null);
  const [planningAssignment, setPlanningAssignment] = useState<Assignment | null>(null);

  // To-do quick add & controls
  const [quickTitle, setQuickTitle] = useState("");
  const [showTaskOptions, setShowTaskOptions] = useState(false);
  const [newPriority, setNewPriority] = useState<Task["priority"]>("medium");
  const [newDueDate, setNewDueDate] = useState("");
  const [newMinutes, setNewMinutes] = useState("");
  const [addingTask, setAddingTask] = useState(false);
  const [showDoneTasks, setShowDoneTasks] = useState(false);

  // Planifier une tâche directement dans l'agenda
  const [planningTask, setPlanningTask] = useState<Task | null>(null);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((curr) => (curr === message ? null : curr));
    }, 4000);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [assignmentsData, tasksData] = await Promise.all([
        api.getAssignments(),
        api.getTasks(),
      ]);
      setError(null);
      setAssignments(assignmentsData);
      setTasks(tasksData);
      setNowMs(Date.now());
    } catch (err) {
      setError(err instanceof ApiClientError ? err.message : "Erreur de chargement.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([api.getAssignments(), api.getTasks()])
      .then(([assignmentsData, tasksData]) => {
        if (!active) return;
        setError(null);
        setAssignments(assignmentsData);
        setTasks(tasksData);
        setNowMs(Date.now());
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

  const filteredAssignments = useMemo(() => {
    const base = assignments.filter((a) => {
      if (filterBy === "open") return a.status !== "submitted";
      if (filterBy === "submitted") return a.status === "submitted";
      return true;
    });
    const sorted = [...base];
    if (sortBy === "course") {
      sorted.sort((a, b) => {
        const cmp = a.courseName.localeCompare(b.courseName, "fr");
        return cmp !== 0 ? cmp : a.deadline.localeCompare(b.deadline);
      });
    } else {
      sorted.sort((a, b) => a.deadline.localeCompare(b.deadline));
    }
    return sorted;
  }, [assignments, filterBy, sortBy]);

  const groupedByCourse = useMemo(() => {
    const map = new Map<string, Assignment[]>();
    for (const a of filteredAssignments) {
      const list = map.get(a.courseName) ?? [];
      list.push(a);
      map.set(a.courseName, list);
    }
    return Array.from(map.entries());
  }, [filteredAssignments]);

  const openAssignmentsCount = assignments.filter((a) => a.status !== "submitted").length;
  const activeTasks = tasks.filter((t) => t.status !== "done");
  const doneTasks = tasks.filter((t) => t.status === "done");

  const handleToggleAssignment = async (assignment: Assignment) => {
    const nextStatus: Assignment["status"] =
      assignment.status === "submitted" ? "pending" : "submitted";
    try {
      const updated = await api.patchAssignment(assignment.id, { status: nextStatus });
      setAssignments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
    } catch {
      // ignore
    }
  };

  const handleQuickAddTask = async (e: FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;

    const estimatedMinutes = newMinutes.trim() ? Number(newMinutes.trim()) : null;
    if (
      estimatedMinutes !== null &&
      (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 1 || estimatedMinutes > 1440)
    ) {
      showToast("Durée : 1 à 1440 min.");
      return;
    }

    setAddingTask(true);
    try {
      const created = await api.createTask({
        title,
        priority: newPriority,
        dueDate: newDueDate || null,
        estimatedMinutes,
      });
      setTasks((prev) => [created, ...prev]);
      setQuickTitle("");
      setNewDueDate("");
      setNewMinutes("");
      setNewPriority("medium");
      setShowTaskOptions(false);
    } catch (err) {
      showToast(err instanceof ApiClientError ? err.message : "Ajout impossible.");
    } finally {
      setAddingTask(false);
    }
  };

  const handleToggleTask = async (task: Task) => {
    const nextStatus: Task["status"] = task.status === "done" ? "todo" : "done";
    try {
      const updated = await api.patchTask(task.id, { status: nextStatus });
      setTasks((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    } catch {
      // ignore
    }
  };

  const handleDeleteTask = async (id: number) => {
    try {
      await api.deleteTask(id);
      setTasks((prev) => prev.filter((t) => t.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex items-center justify-between gap-4">
        <h1 className="text-[20px] font-semibold tracking-tight text-[#111111]">
          Devoirs
        </h1>

        <button
          type="button"
          onClick={() => {
            setEditingAssignment(null);
            setAssignModalOpen(true);
          }}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[#18181B] px-3 text-[13px] font-medium text-white transition-colors duration-150 hover:bg-[#111111]"
        >
          <PlusIcon size={14} />
          Devoir
        </button>
      </div>

      {/* Confirmation */}
      {toast && (
        <div className="flex items-center justify-between gap-3 border-b border-[#EAEAEA] pb-2 text-[12px] text-[#666666]">
          <span>{toast}</span>
          <Link href="/agenda" className="text-[#111111] underline underline-offset-4">
            Agenda
          </Link>
        </div>
      )}

      {/* Onglets mobile */}
      <div className="flex items-center gap-5 border-b border-[#EAEAEA] text-[13px] lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("assignments")}
          className={`pb-2 transition-colors duration-150 ${
            mobileTab === "assignments"
              ? "border-b border-[#0F766E] font-medium text-[#111111]"
              : "border-b border-transparent text-[#999999]"
          }`}
        >
          Devoirs <span className="font-mono text-[12px] tabular-nums">{openAssignmentsCount}</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("tasks")}
          className={`pb-2 transition-colors duration-150 ${
            mobileTab === "tasks"
              ? "border-b border-[#0F766E] font-medium text-[#111111]"
              : "border-b border-transparent text-[#999999]"
          }`}
        >
          To-do <span className="font-mono text-[12px] tabular-nums">{activeTasks.length}</span>
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
          <div className="h-64 animate-pulse rounded-lg border border-[#EAEAEA] bg-white lg:col-span-7" />
          <div className="h-64 animate-pulse rounded-lg border border-[#EAEAEA] bg-white lg:col-span-5" />
        </div>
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
      ) : (
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-12 lg:gap-8">
          {/* Devoirs */}
          <section
            className={`space-y-4 lg:col-span-7 ${
              mobileTab === "assignments" ? "block" : "hidden lg:block"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <div className="inline-flex items-center gap-3.5">
                {(
                  [
                    { key: "open", label: "Ouverts" },
                    { key: "all", label: "Tous" },
                    { key: "submitted", label: "Rendus" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setFilterBy(item.key)}
                    className={`transition-colors duration-150 ${
                      filterBy === item.key
                        ? "font-medium text-[#111111]"
                        : "text-[#999999] hover:text-[#666666]"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSortBy("deadline")}
                  className={`transition-colors duration-150 ${
                    sortBy === "deadline"
                      ? "font-medium text-[#111111]"
                      : "text-[#999999] hover:text-[#666666]"
                  }`}
                >
                  Échéance
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("course")}
                  className={`transition-colors duration-150 ${
                    sortBy === "course"
                      ? "font-medium text-[#111111]"
                      : "text-[#999999] hover:text-[#666666]"
                  }`}
                >
                  Matière
                </button>
              </div>
            </div>

            {filteredAssignments.length === 0 ? (
              <p className="border-t border-[#F0F0F0] py-8 text-center text-[13px] text-[#999999]">
                —
              </p>
            ) : sortBy === "course" ? (
              <div className="space-y-6">
                {groupedByCourse.map(([course, list]) => (
                  <div key={course} className="space-y-1.5">
                    <h2 className="text-[11px] font-medium uppercase tracking-wider text-[#999999]">
                      {course}
                    </h2>
                    <ul className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
                      {list.map((assignment) => (
                        <AssignmentRow
                          key={assignment.id}
                          assignment={assignment}
                          nowMs={nowMs}
                          hideCourse
                          onToggle={handleToggleAssignment}
                          onEdit={(a) => {
                            setEditingAssignment(a);
                            setAssignModalOpen(true);
                          }}
                          onPlan={setPlanningAssignment}
                        />
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : (
              <ul className="divide-y divide-[#F0F0F0] rounded-lg border border-[#EAEAEA] bg-white">
                {filteredAssignments.map((assignment) => (
                  <AssignmentRow
                    key={assignment.id}
                    assignment={assignment}
                    nowMs={nowMs}
                    onToggle={handleToggleAssignment}
                    onEdit={(a) => {
                      setEditingAssignment(a);
                      setAssignModalOpen(true);
                    }}
                    onPlan={setPlanningAssignment}
                  />
                ))}
              </ul>
            )}
          </section>

          {/* To-do */}
          <section
            className={`space-y-4 lg:col-span-5 ${
              mobileTab === "tasks" ? "block" : "hidden lg:block"
            }`}
          >
            <h2 className="hidden text-[12px] font-medium uppercase tracking-wider text-[#999999] lg:block">
              To-do
            </h2>

            <div className="overflow-hidden rounded-lg border border-[#EAEAEA] bg-white">
              {/* Ajout rapide en 1 ligne */}
              <form
                onSubmit={handleQuickAddTask}
                className="border-b border-[#F0F0F0] px-3 py-2.5"
              >
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Nouvelle tâche…"
                    className="h-8 flex-1 bg-transparent px-1 text-[13px] text-[#111111] placeholder:text-[#999999] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTaskOptions((prev) => !prev)}
                    className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded transition-colors duration-150 ${
                      showTaskOptions
                        ? "bg-[#F4F4F5] text-[#111111]"
                        : "text-[#999999] hover:text-[#111111]"
                    }`}
                    aria-label="Options"
                  >
                    <SlidersIcon size={13} />
                  </button>
                  <button
                    type="submit"
                    disabled={addingTask || !quickTitle.trim()}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-[#18181B] text-white transition-colors duration-150 hover:bg-[#111111] disabled:opacity-30"
                    aria-label="Ajouter"
                  >
                    <PlusIcon size={14} />
                  </button>
                </div>

                {showTaskOptions && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-[#F0F0F0] pt-2.5">
                    <select
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as Task["priority"])}
                      aria-label="Priorité"
                      className="h-7 rounded-md border border-[#EAEAEA] bg-white px-2 text-[12px] text-[#666666] focus:border-[#18181B] focus:outline-none"
                    >
                      {TASK_PRIORITY_VALUES.map((p) => (
                        <option key={p} value={p}>
                          {TASK_PRIORITY_META[p].label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      aria-label="Échéance"
                      className="h-7 rounded-md border border-[#EAEAEA] bg-white px-2 text-[12px] tabular-nums text-[#666666] focus:border-[#18181B] focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={newMinutes}
                      onChange={(e) => setNewMinutes(e.target.value)}
                      placeholder="min"
                      className="h-7 w-16 rounded-md border border-[#EAEAEA] bg-white px-2 text-[12px] tabular-nums text-[#666666] placeholder:text-[#999999] focus:border-[#18181B] focus:outline-none"
                    />
                  </div>
                )}
              </form>

              {/* Tâches actives */}
              {activeTasks.length === 0 ? (
                <p className="py-8 text-center text-[13px] text-[#999999]">—</p>
              ) : (
                <ul className="divide-y divide-[#F0F0F0]">
                  {activeTasks.map((task) => {
                    const isOverdue = task.dueDate !== null && today !== "" && task.dueDate < today;
                    const metaBits = [
                      task.dueDate
                        ? today
                          ? formatDateRelative(task.dueDate, today, DEFAULT_TIMEZONE)
                          : task.dueDate
                        : null,
                      task.estimatedMinutes ? formatDuration(task.estimatedMinutes) : null,
                    ].filter(Boolean);

                    return (
                      <li
                        key={task.id}
                        className="group flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-[#FAFAFA]"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTask(task)}
                          aria-label={`Terminer ${task.title}`}
                          className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#CCCCCC] bg-white text-transparent transition-colors duration-150 hover:border-[#18181B]"
                        >
                          <CheckIcon size={10} strokeWidth={2.4} />
                        </button>

                        <span className="min-w-0 flex-1 truncate text-[13px] text-[#111111]">
                          {task.title}
                        </span>

                        {metaBits.length > 0 && (
                          <span
                            className={`shrink-0 text-[12px] tabular-nums ${
                              isOverdue ? "font-medium text-[#111111]" : "text-[#999999]"
                            }`}
                          >
                            {metaBits.join(" · ")}
                          </span>
                        )}

                        <div className="flex shrink-0 items-center gap-1 opacity-100 transition-opacity duration-150 sm:opacity-0 sm:group-hover:opacity-100">
                          <button
                            type="button"
                            onClick={() => setPlanningTask(task)}
                            className="rounded p-1 text-[#999999] transition-colors duration-150 hover:text-[#111111]"
                            aria-label={`Planifier ${task.title}`}
                          >
                            <CalendarPlusIcon size={13} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            className="rounded p-1 text-[#999999] transition-colors duration-150 hover:text-[#B91C1C]"
                            aria-label={`Supprimer ${task.title}`}
                          >
                            <TrashIcon size={13} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Terminées */}
              {doneTasks.length > 0 && (
                <div className="border-t border-[#F0F0F0]">
                  <button
                    type="button"
                    onClick={() => setShowDoneTasks((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-2 text-[12px] text-[#999999] transition-colors duration-150 hover:text-[#666666]"
                  >
                    <span className="tabular-nums">Terminées ({doneTasks.length})</span>
                    <ChevronDownIcon
                      size={13}
                      className={`transition-transform duration-150 ${showDoneTasks ? "rotate-180" : ""}`}
                    />
                  </button>

                  {showDoneTasks && (
                    <ul className="divide-y divide-[#F0F0F0] border-t border-[#F0F0F0]">
                      {doneTasks.map((task) => (
                        <li key={task.id} className="flex items-center gap-3 px-4 py-2">
                          <button
                            type="button"
                            onClick={() => handleToggleTask(task)}
                            className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full border border-[#18181B] bg-[#18181B] text-white"
                            aria-label={`Rouvrir ${task.title}`}
                          >
                            <CheckIcon size={10} strokeWidth={2.4} />
                          </button>
                          <span className="min-w-0 flex-1 truncate text-[13px] text-[#999999] line-through">
                            {task.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            className="rounded p-1 text-[#CCCCCC] transition-colors duration-150 hover:text-[#B91C1C]"
                            aria-label={`Supprimer ${task.title}`}
                          >
                            <TrashIcon size={12} />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      <AssignmentModal
        open={assignModalOpen}
        assignment={editingAssignment}
        onClose={() => setAssignModalOpen(false)}
        onSaved={loadData}
      />

      <PlanAssignmentModal
        assignment={planningAssignment}
        onClose={() => setPlanningAssignment(null)}
        onPlanned={(msg) => {
          loadData();
          showToast(msg);
        }}
      />

      <BlockModal
        open={Boolean(planningTask)}
        onClose={() => setPlanningTask(null)}
        onSaved={() => {
          showToast("Planifié.");
        }}
        initialDate={planningTask?.dueDate ?? (today || undefined)}
        initialCategory="task"
        initialTitle={planningTask?.title ?? ""}
        initialLinkedTaskId={planningTask?.id ?? null}
        tasks={tasks}
      />
    </div>
  );
}

function AssignmentRow({
  assignment,
  nowMs,
  hideCourse = false,
  onToggle,
  onEdit,
  onPlan,
}: {
  assignment: Assignment;
  nowMs: number;
  hideCourse?: boolean;
  onToggle: (assignment: Assignment) => void;
  onEdit: (assignment: Assignment) => void;
  onPlan: (assignment: Assignment) => void;
}) {
  const isSubmitted = assignment.status === "submitted";
  const deadlineMs = new Date(assignment.deadline).getTime();
  const isOverdue = !isSubmitted && nowMs > 0 && deadlineMs < nowMs;
  const isUrgent = !isSubmitted && nowMs > 0 && !isOverdue && deadlineMs - nowMs <= 72 * 3600 * 1000;

  return (
    <li
      className={`group flex items-center gap-3 px-4 py-2.5 transition-colors duration-150 hover:bg-[#FAFAFA] ${
        isSubmitted ? "opacity-45" : ""
      }`}
    >
      <button
        type="button"
        onClick={() => onToggle(assignment)}
        aria-label={isSubmitted ? `Rouvrir ${assignment.title}` : `Rendre ${assignment.title}`}
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
          isSubmitted
            ? "border-[#18181B] bg-[#18181B] text-white"
            : "border-[#CCCCCC] bg-white text-transparent hover:border-[#18181B]"
        }`}
      >
        <CheckIcon size={10} strokeWidth={2.4} />
      </button>

      <button
        type="button"
        onClick={() => onEdit(assignment)}
        className="flex min-w-0 flex-1 items-center gap-3 text-left"
      >
        <span
          className={`min-w-0 flex-1 truncate text-[13px] ${
            isSubmitted ? "line-through text-[#666666]" : "text-[#111111]"
          }`}
        >
          {assignment.title}
        </span>

        <span
          className={`shrink-0 truncate text-[12px] tabular-nums max-w-[190px] ${
            isOverdue
              ? "font-medium text-[#111111]"
              : isUrgent
                ? "text-[#0F766E]"
                : "text-[#999999]"
          }`}
        >
          {!hideCourse ? `${assignment.courseName} · ` : ""}
          {isSubmitted
            ? formatInstant(assignment.deadline, DEFAULT_TIMEZONE).split(" à ")[0]
            : nowMs > 0
              ? formatCountdown(assignment.deadline, nowMs)
              : formatInstant(assignment.deadline, DEFAULT_TIMEZONE).split(" à ")[0]}
        </span>
      </button>

      <button
        type="button"
        onClick={() => onPlan(assignment)}
        className="shrink-0 rounded-md px-2 py-1 text-[12px] text-[#666666] opacity-100 transition-all duration-150 hover:bg-[#F0F0F0] hover:text-[#111111] sm:opacity-0 sm:group-hover:opacity-100"
      >
        Planifier
      </button>
    </li>
  );
}
