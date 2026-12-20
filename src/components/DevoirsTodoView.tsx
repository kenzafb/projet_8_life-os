"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import type { Assignment, Task } from "@/db/schema";
import { api, ApiClientError } from "@/lib/api-client";
import {
  ASSIGNMENT_STATUS_META,
  ASSIGNMENT_STATUS_VALUES,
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
  AlertCircleIcon,
  BookOpenIcon,
  CalendarPlusIcon,
  CheckIcon,
  ChevronDownIcon,
  EditIcon,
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
      setError(err instanceof ApiClientError ? err.message : "Impossible de charger les données.");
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
        setError(err instanceof ApiClientError ? err.message : "Impossible de charger les données.");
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

  const handleAssignmentStatus = async (assignment: Assignment, status: Assignment["status"]) => {
    if (assignment.status === status) return;
    try {
      const updated = await api.patchAssignment(assignment.id, { status });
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
      showToast("La durée estimée doit être entre 1 et 1440 min.");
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
    <div className="space-y-5">
      {/* En-tête */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-[26px]">
            Devoirs &amp; To-do
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {openAssignmentsCount} devoir{openAssignmentsCount > 1 ? "s" : ""} ouvert
            {openAssignmentsCount > 1 ? "s" : ""} · {activeTasks.length} tâche
            {activeTasks.length > 1 ? "s" : ""} en attente
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingAssignment(null);
            setAssignModalOpen(true);
          }}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-zinc-900 px-3.5 text-sm font-medium text-white transition-colors hover:bg-zinc-800"
        >
          <PlusIcon size={15} />
          Nouveau devoir
        </button>
      </div>

      {/* Confirmation discrète (ex. planification dans l'agenda) */}
      {toast && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs text-emerald-900">
          <span>{toast}</span>
          <Link href="/agenda" className="font-medium underline underline-offset-4">
            Voir l&apos;agenda
          </Link>
        </div>
      )}

      {/* Sélecteur mobile */}
      <div className="grid grid-cols-2 rounded-xl border border-zinc-200/80 bg-zinc-100/70 p-0.5 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileTab("assignments")}
          className={`rounded-[10px] py-2 text-xs font-medium transition-all ${
            mobileTab === "assignments"
              ? "bg-white text-zinc-900 shadow-xs"
              : "text-zinc-500 hover:text-zinc-800"
          }`}
        >
          Devoirs ({openAssignmentsCount})
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("tasks")}
          className={`rounded-[10px] py-2 text-xs font-medium transition-all ${
            mobileTab === "tasks"
              ? "bg-white text-zinc-900 shadow-xs"
              : "text-zinc-500 hover:text-zinc-800"
          }`}
        >
          To-do ({activeTasks.length})
        </button>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="h-72 animate-pulse rounded-2xl border border-zinc-200/70 bg-white lg:col-span-7" />
          <div className="h-72 animate-pulse rounded-2xl border border-zinc-200/70 bg-white lg:col-span-5" />
        </div>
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
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Colonne Devoirs */}
          <section
            className={`space-y-4 lg:col-span-7 ${
              mobileTab === "assignments" ? "block" : "hidden lg:block"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex rounded-xl border border-zinc-200/80 bg-white p-0.5">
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
                    className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                      filterBy === item.key
                        ? "bg-stone-100 text-zinc-900"
                        : "text-zinc-500 hover:text-zinc-800"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>

              <div className="inline-flex items-center gap-1 rounded-xl border border-zinc-200/80 bg-white p-0.5">
                <button
                  type="button"
                  onClick={() => setSortBy("deadline")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    sortBy === "deadline"
                      ? "bg-stone-100 text-zinc-900"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  Par échéance
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy("course")}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                    sortBy === "course"
                      ? "bg-stone-100 text-zinc-900"
                      : "text-zinc-500 hover:text-zinc-800"
                  }`}
                >
                  Par matière
                </button>
              </div>
            </div>

            {filteredAssignments.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-zinc-200 bg-white px-5 py-10 text-center">
                <BookOpenIcon size={20} className="mx-auto text-zinc-300" />
                <p className="mt-2 text-sm text-zinc-500">Aucun devoir dans cette vue.</p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAssignment(null);
                    setAssignModalOpen(true);
                  }}
                  className="mt-2 text-xs font-medium text-zinc-700 underline underline-offset-4 hover:text-zinc-900"
                >
                  Ajouter un devoir
                </button>
              </div>
            ) : sortBy === "course" ? (
              <div className="space-y-4">
                {groupedByCourse.map(([course, list]) => (
                  <div key={course} className="space-y-2">
                    <h2 className="flex items-center gap-2 px-1 text-xs font-semibold uppercase tracking-wider text-zinc-500">
                      <span>{course}</span>
                      <span className="font-normal text-zinc-400 tabular-nums">
                        ({list.length})
                      </span>
                    </h2>
                    <div className="space-y-2.5">
                      {list.map((assignment) => (
                        <AssignmentCard
                          key={assignment.id}
                          assignment={assignment}
                          nowMs={nowMs}
                          onStatusChange={handleAssignmentStatus}
                          onEdit={(a) => {
                            setEditingAssignment(a);
                            setAssignModalOpen(true);
                          }}
                          onPlan={setPlanningAssignment}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredAssignments.map((assignment) => (
                  <AssignmentCard
                    key={assignment.id}
                    assignment={assignment}
                    nowMs={nowMs}
                    onStatusChange={handleAssignmentStatus}
                    onEdit={(a) => {
                      setEditingAssignment(a);
                      setAssignModalOpen(true);
                    }}
                    onPlan={setPlanningAssignment}
                  />
                ))}
              </div>
            )}
          </section>

          {/* Colonne To-do */}
          <section
            className={`lg:col-span-5 ${
              mobileTab === "tasks" ? "block" : "hidden lg:block"
            }`}
          >
            <div className="overflow-hidden rounded-2xl border border-zinc-200/80 bg-white">
              <div className="border-b border-zinc-100 px-5 py-3.5">
                <h2 className="text-base font-semibold tracking-tight text-zinc-900">To-do</h2>
                <p className="text-xs text-zinc-400">Ajout rapide en une ligne</p>
              </div>

              {/* Formulaire d'ajout rapide */}
              <form onSubmit={handleQuickAddTask} className="border-b border-zinc-100 bg-stone-50/40 p-3.5">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={quickTitle}
                    onChange={(e) => setQuickTitle(e.target.value)}
                    placeholder="Ajouter une tâche et appuyer sur Entrée…"
                    className="h-9 flex-1 rounded-xl border border-zinc-200 bg-white px-3 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowTaskOptions((prev) => !prev)}
                    className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      showTaskOptions
                        ? "border-zinc-900 bg-zinc-900 text-white"
                        : "border-zinc-200 bg-white text-zinc-500 hover:text-zinc-800"
                    }`}
                    title="Options (priorité, date, durée)"
                    aria-label="Options de tâche"
                  >
                    <SlidersIcon size={14} />
                  </button>
                  <button
                    type="submit"
                    disabled={addingTask || !quickTitle.trim()}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-900 text-white transition-colors hover:bg-zinc-800 disabled:opacity-40"
                    aria-label="Ajouter la tâche"
                  >
                    <PlusIcon size={16} />
                  </button>
                </div>

                {showTaskOptions && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <select
                      value={newPriority}
                      onChange={(e) => setNewPriority(e.target.value as Task["priority"])}
                      aria-label="Priorité"
                      className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs text-zinc-700 focus:border-zinc-400 focus:outline-none"
                    >
                      {TASK_PRIORITY_VALUES.map((p) => (
                        <option key={p} value={p}>
                          Priorité : {TASK_PRIORITY_META[p].label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={newDueDate}
                      onChange={(e) => setNewDueDate(e.target.value)}
                      aria-label="Échéance"
                      className="h-8 rounded-lg border border-zinc-200 bg-white px-2 text-xs tabular-nums text-zinc-700 focus:border-zinc-400 focus:outline-none"
                    />
                    <input
                      type="number"
                      min={1}
                      max={1440}
                      value={newMinutes}
                      onChange={(e) => setNewMinutes(e.target.value)}
                      placeholder="Durée (min)"
                      className="h-8 w-24 rounded-lg border border-zinc-200 bg-white px-2 text-xs tabular-nums text-zinc-700 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none"
                    />
                  </div>
                )}
              </form>

              {/* Liste des tâches actives */}
              {activeTasks.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-zinc-500">
                  Aucune tâche en cours. Profitez-en !
                </p>
              ) : (
                <ul className="divide-y divide-zinc-100">
                  {activeTasks.map((task) => {
                    const prio = TASK_PRIORITY_META[task.priority];
                    const isOverdue = task.dueDate !== null && today !== "" && task.dueDate < today;
                    return (
                      <li
                        key={task.id}
                        className="group flex items-start gap-3 px-4 py-3 transition-colors hover:bg-zinc-50/70"
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleTask(task)}
                          className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-zinc-300 bg-white text-transparent transition-colors hover:border-zinc-600"
                          aria-label={`Terminer ${task.title}`}
                        >
                          <CheckIcon size={12} strokeWidth={2.5} />
                        </button>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-start gap-2">
                            <span
                              className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${prio.dot}`}
                              title={`Priorité ${prio.label}`}
                            />
                            <p className="text-sm leading-snug text-zinc-900">{task.title}</p>
                          </div>

                          {(task.dueDate || task.estimatedMinutes) && (
                            <div className="mt-1 flex flex-wrap items-center gap-2 pl-3.5 text-[11px] text-zinc-500">
                              {task.dueDate && (
                                <span
                                  className={
                                    isOverdue ? "font-medium text-rose-600" : "text-zinc-500"
                                  }
                                >
                                  {today ? formatDateRelative(task.dueDate, today, DEFAULT_TIMEZONE) : task.dueDate}
                                </span>
                              )}
                              {task.estimatedMinutes && (
                                <span className="tabular-nums text-zinc-400">
                                  {formatDuration(task.estimatedMinutes)}
                                </span>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => setPlanningTask(task)}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
                            title="Planifier dans l'agenda"
                            aria-label={`Planifier ${task.title}`}
                          >
                            <CalendarPlusIcon size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            className="rounded-lg p-1.5 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                            title="Supprimer"
                            aria-label={`Supprimer ${task.title}`}
                          >
                            <TrashIcon size={14} />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}

              {/* Tâches terminées (repliable) */}
              {doneTasks.length > 0 && (
                <div className="border-t border-zinc-100">
                  <button
                    type="button"
                    onClick={() => setShowDoneTasks((prev) => !prev)}
                    className="flex w-full items-center justify-between px-4 py-2.5 text-xs text-zinc-500 hover:bg-zinc-50"
                  >
                    <span>
                      Terminées ({doneTasks.length})
                    </span>
                    <ChevronDownIcon
                      size={14}
                      className={`transition-transform ${showDoneTasks ? "rotate-180" : ""}`}
                    />
                  </button>

                  {showDoneTasks && (
                    <ul className="divide-y divide-zinc-100 border-t border-zinc-100 bg-zinc-50/40">
                      {doneTasks.map((task) => (
                        <li key={task.id} className="flex items-center gap-3 px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleTask(task)}
                            className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md border border-emerald-600 bg-emerald-600 text-white"
                            aria-label={`Rouvrir ${task.title}`}
                          >
                            <CheckIcon size={12} strokeWidth={2.5} />
                          </button>
                          <span className="min-w-0 flex-1 truncate text-sm text-zinc-400 line-through">
                            {task.title}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleDeleteTask(task.id)}
                            className="rounded-lg p-1 text-zinc-400 hover:bg-rose-50 hover:text-rose-600"
                            aria-label={`Supprimer ${task.title}`}
                          >
                            <TrashIcon size={13} />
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
          showToast("Tâche planifiée dans l'agenda.");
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

function AssignmentCard({
  assignment,
  nowMs,
  onStatusChange,
  onEdit,
  onPlan,
}: {
  assignment: Assignment;
  nowMs: number;
  onStatusChange: (assignment: Assignment, status: Assignment["status"]) => void;
  onEdit: (assignment: Assignment) => void;
  onPlan: (assignment: Assignment) => void;
}) {
  const isSubmitted = assignment.status === "submitted";
  const deadlineMs = new Date(assignment.deadline).getTime();
  const isOverdue = !isSubmitted && nowMs > 0 && deadlineMs < nowMs;
  const isUrgent = !isSubmitted && nowMs > 0 && !isOverdue && deadlineMs - nowMs <= 72 * 3600 * 1000;

  return (
    <article
      className={`rounded-2xl border bg-white p-4 transition-colors ${
        isOverdue
          ? "border-rose-200/90"
          : isUrgent
            ? "border-amber-200/90"
            : "border-zinc-200/80"
      } ${isSubmitted ? "opacity-70" : ""}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-stone-100 px-2 py-0.5 text-[11px] font-medium text-stone-700">
              {assignment.courseName}
            </span>
            {assignment.gradeTarget !== null && (
              <span className="text-[11px] text-zinc-400 tabular-nums">
                Objectif {assignment.gradeTarget}/20
              </span>
            )}
          </div>
          <h3
            className={`mt-1.5 text-[15px] font-semibold leading-snug ${
              isSubmitted ? "line-through text-zinc-500" : "text-zinc-900"
            }`}
          >
            {assignment.title}
          </h3>
          {assignment.description && (
            <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-zinc-500">
              {assignment.description}
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onEdit(assignment)}
          className="shrink-0 rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-800"
          aria-label={`Modifier ${assignment.title}`}
        >
          <EditIcon size={14} />
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-zinc-500">
            Pour le {formatInstant(assignment.deadline, DEFAULT_TIMEZONE)}
          </span>
          {!isSubmitted && (
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium tabular-nums ${
                isOverdue
                  ? "bg-rose-100 text-rose-700"
                  : isUrgent
                    ? "bg-amber-100/80 text-amber-800"
                    : "bg-zinc-100 text-zinc-600"
              }`}
            >
              {formatCountdown(assignment.deadline, nowMs)}
            </span>
          )}
        </div>
      </div>

      <div className="mt-3.5 flex flex-wrap items-center justify-between gap-2.5 border-t border-zinc-100 pt-3">
        <div className="inline-flex rounded-lg border border-zinc-200/80 bg-zinc-50/80 p-0.5">
          {ASSIGNMENT_STATUS_VALUES.map((s) => {
            const meta = ASSIGNMENT_STATUS_META[s];
            const active = assignment.status === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => onStatusChange(assignment, s)}
                className={`rounded-md px-2 py-1 text-[11px] transition-colors ${
                  active
                    ? "bg-white font-medium text-zinc-900 shadow-xs"
                    : "text-zinc-500 hover:text-zinc-800"
                }`}
              >
                {meta.label}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => onPlan(assignment)}
          className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-800 transition-colors hover:border-zinc-300 hover:bg-zinc-50"
        >
          <CalendarPlusIcon size={13} className="text-zinc-600" />
          Planifier dans l&apos;agenda
        </button>
      </div>
    </article>
  );
}
