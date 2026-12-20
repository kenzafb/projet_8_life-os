# Règles du Projet : LifeOS (Mini-Notion Perso)

## Objectif
Application web personnelle tout-en-un : planification des journées, gestion des tâches, suivi des devoirs/cours et journal de sommeil.

## Stack Technique imposée
- **Framework :** Next.js (App Router) + TypeScript
- **Base de données :** SQLite locale (`better-sqlite3` ou Prisma avec SQLite) pour un stockage local rapide, portable et sans dépendance cloud
- **UI / Style :** Tailwind CSS, design clair, sobre, moderne et accessible (pas de thème sombre néon)
- **Validation :** Zod pour toutes les entrées API/formulaires

## Modèle de données (4 tables clés)
1. `tasks` : id, title, status (todo, doing, done), priority (low, medium, high), due_date, estimated_minutes, created_at
2. `assignments` : id, course_name, title, description, deadline, status (pending, in_progress, submitted), grade_target
3. `sleep_logs` : id, date, bedtime, wake_time, duration_minutes, quality_score (1-5), notes
4. `daily_blocks` : id, date, start_time, end_time, title, category (study, task, rest, routine), linked_task_id, completed

## Règles de développement
- Toujours valider les schémas de données et les fuseaux horaires avant d'écrire l'UI.
- Garder les composants simples, modulaires et typés strictement.
- Mettre à jour la section "État d'avancement" ci-dessous après chaque fonctionnalité majeure.

## État d'avancement
- [x] Initialisation Next.js + SQLite (Next.js 16, Drizzle + better-sqlite3, API CRUD validée par Zod)
- [x] Schéma de base de données et seed de données de test
- [ ] Vue Journée (blocs horaires)
- [ ] Vue Tâches & Devoirs
- [ ] Vue Journal de Sommeil + statistiques simples
