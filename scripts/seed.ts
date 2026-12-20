/**
 * Réinitialise la base locale avec des données d'exemple réalistes.
 * Usage : npm run db:seed   (après npm run db:migrate)
 *
 * Toutes les dates sont calculées à partir d'aujourd'hui dans APP_TIMEZONE.
 */
import { sql } from "drizzle-orm";
import { createDatabase, DATABASE_PATH } from "@/db/client";
import { assignments, dailyBlocks, sleepLogs, tasks } from "@/db/schema";
import { addDays, APP_TIMEZONE, todayInTimeZone, zonedToUtcIso } from "@/lib/time";
import { assignmentCreateSchema } from "@/lib/validation/assignments";
import { dailyBlockCreateSchema } from "@/lib/validation/daily-blocks";
import { sleepLogCreateSchema } from "@/lib/validation/sleep-logs";
import { taskCreateSchema } from "@/lib/validation/tasks";

const db = createDatabase();
const today = todayInTimeZone(APP_TIMEZONE);
const day = (offset: number) => addDays(today, offset);
const deadline = (offset: number, time: string) => zonedToUtcIso(day(offset), time, APP_TIMEZONE);

// Les données passent par les mêmes schémas Zod que l'API.
const taskSeed = [
  { title: "Réviser le chapitre 4 de probabilités", status: "doing", priority: "high", dueDate: day(1), estimatedMinutes: 90 },
  { title: "Prendre rendez-vous chez le dentiste", status: "todo", priority: "medium", dueDate: day(3), estimatedMinutes: 10 },
  { title: "Faire les courses de la semaine", status: "todo", priority: "medium", dueDate: day(0), estimatedMinutes: 45 },
  { title: "Relire les notes du cours de réseaux", status: "todo", priority: "low", dueDate: day(2), estimatedMinutes: 30 },
  { title: "Payer le loyer", status: "done", priority: "high", dueDate: day(-2), estimatedMinutes: 5 },
  { title: "Mettre à jour le CV pour le stage", status: "todo", priority: "high", dueDate: day(6), estimatedMinutes: 60 },
  { title: "Ranger le bureau", status: "todo", priority: "low", dueDate: null, estimatedMinutes: 20 },
  { title: "Envoyer le mail au tuteur de projet", status: "done", priority: "medium", dueDate: day(-1), estimatedMinutes: 15 },
].map((t) => taskCreateSchema.parse(t));

const assignmentSeed = [
  {
    courseName: "Probabilités & Statistiques",
    title: "TD 5 — Lois continues",
    description: "Exercices 1 à 6, rédiger proprement l'exercice 4 (loi exponentielle).",
    deadline: deadline(2, "23:59"),
    status: "in_progress",
    gradeTarget: 15,
  },
  {
    courseName: "Réseaux",
    title: "Compte rendu TP Wireshark",
    description: "Analyse d'une capture HTTP/TCP : handshake, fenêtres, retransmissions.",
    deadline: deadline(5, "18:00"),
    status: "pending",
    gradeTarget: 14,
  },
  {
    courseName: "Anglais",
    title: "Essay — Remote work and productivity",
    description: "400 mots, argumentation pour/contre.",
    deadline: deadline(9, "12:00"),
    status: "pending",
    gradeTarget: 16,
  },
  {
    courseName: "Bases de données",
    title: "Projet — Modélisation d'une bibliothèque",
    description: "MCD, MLD et script SQL de création + 10 requêtes.",
    deadline: deadline(14, "23:59"),
    status: "pending",
    gradeTarget: 17,
  },
  {
    courseName: "Algorithmique",
    title: "DM 3 — Graphes et plus courts chemins",
    description: "Dijkstra et Bellman-Ford, preuve de correction.",
    deadline: deadline(-3, "23:59"),
    status: "submitted",
    gradeTarget: 15.5,
  },
].map((a) => assignmentCreateSchema.parse(a));

// 14 dernières nuits ("nuit du X" = jour du coucher), la plus ancienne en premier.
const nights: Array<[bedtime: string, wakeTime: string, quality: number, notes: string | null]> = [
  ["23:40", "07:30", 4, null],
  ["00:15", "07:30", 3, "Endormissement long"],
  ["23:05", "07:00", 4, null],
  ["01:10", "08:45", 2, "Révisions tardives"],
  ["00:30", "10:00", 4, "Grasse matinée"],
  ["23:30", "08:30", 5, null],
  ["22:50", "06:45", 4, "Sport la veille"],
  ["23:15", "07:15", 4, null],
  ["00:45", "07:15", 2, "Réveils nocturnes"],
  ["23:20", "07:20", 3, null],
  ["23:00", "07:00", 5, "Très reposé"],
  ["00:20", "09:30", 4, null],
  ["23:45", "09:00", 4, null],
  ["23:10", "07:10", 3, "Café trop tard"],
];
const sleepSeed = nights.map(([bedtime, wakeTime, qualityScore, notes], i) =>
  sleepLogCreateSchema.parse({ date: day(i - nights.length), bedtime, wakeTime, qualityScore, notes }),
);

console.log(`Base : ${DATABASE_PATH}`);
console.log(`Aujourd'hui (${APP_TIMEZONE}) : ${today}`);

db.transaction((tx) => {
  tx.delete(dailyBlocks).run();
  tx.delete(sleepLogs).run();
  tx.delete(assignments).run();
  tx.delete(tasks).run();
  tx.run(sql`DELETE FROM sqlite_sequence`);

  const insertedTasks = tx.insert(tasks).values(taskSeed).returning().all();
  const taskId = (title: string) => {
    const task = insertedTasks.find((t) => t.title === title);
    if (!task) throw new Error(`Tâche de seed introuvable : ${title}`);
    return task.id;
  };

  tx.insert(assignments).values(assignmentSeed).run();
  tx.insert(sleepLogs).values(sleepSeed).run();

  const blockSeed = [
    // Aujourd'hui
    { date: day(0), startTime: "07:30", endTime: "08:00", title: "Petit-déjeuner & planning du jour", category: "routine", completed: true },
    { date: day(0), startTime: "08:30", endTime: "10:00", title: "Révisions probabilités", category: "study", linkedTaskId: taskId("Réviser le chapitre 4 de probabilités"), completed: true },
    { date: day(0), startTime: "10:15", endTime: "12:00", title: "TD 5 — Lois continues", category: "study" },
    { date: day(0), startTime: "12:00", endTime: "13:00", title: "Déjeuner", category: "rest" },
    { date: day(0), startTime: "14:00", endTime: "15:30", title: "TP Réseaux — capture Wireshark", category: "study" },
    { date: day(0), startTime: "17:00", endTime: "17:45", title: "Courses", category: "task", linkedTaskId: taskId("Faire les courses de la semaine") },
    { date: day(0), startTime: "18:30", endTime: "19:30", title: "Course à pied", category: "rest" },
    { date: day(0), startTime: "22:30", endTime: "23:00", title: "Lecture & préparation du lendemain", category: "routine" },
    // Demain
    { date: day(1), startTime: "07:30", endTime: "08:00", title: "Petit-déjeuner & planning du jour", category: "routine" },
    { date: day(1), startTime: "09:00", endTime: "10:30", title: "Relire les notes de réseaux", category: "study", linkedTaskId: taskId("Relire les notes du cours de réseaux") },
    { date: day(1), startTime: "11:00", endTime: "11:15", title: "Appeler le dentiste", category: "task", linkedTaskId: taskId("Prendre rendez-vous chez le dentiste") },
    { date: day(1), startTime: "14:00", endTime: "15:00", title: "Mise à jour du CV", category: "task", linkedTaskId: taskId("Mettre à jour le CV pour le stage") },
  ].map((b) => dailyBlockCreateSchema.parse(b));

  tx.insert(dailyBlocks).values(blockSeed).run();

  console.log(
    `Seed terminé : ${insertedTasks.length} tâches, ${assignmentSeed.length} devoirs, ` +
      `${sleepSeed.length} nuits, ${blockSeed.length} blocs.`,
  );
});

db.$client.close();
