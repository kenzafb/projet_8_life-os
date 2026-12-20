# LifeOS

Mini-Notion personnel : journées, tâches, devoirs et sommeil. Tout reste en local (SQLite).

Stack : Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · SQLite (`better-sqlite3`) + Drizzle ORM · Zod.

## Démarrage

```bash
npm install
npm run db:migrate   # crée data/lifeos.db et applique drizzle/
npm run db:seed      # données d'exemple (réinitialise les 4 tables)
npm run dev          # http://localhost:3000
```

| Script | Rôle |
| --- | --- |
| `db:generate` | Génère une migration SQL après modification de `src/db/schema.ts` |
| `db:migrate` | Applique les migrations |
| `db:seed` | Vide et repeuple la base avec des données relatives à aujourd'hui |
| `db:reset` | Supprime la base, migre, puis seed |
| `db:studio` | Explorateur Drizzle Studio |
| `typecheck` / `lint` | Vérifications TypeScript / ESLint |

Variables d'environnement (facultatives) : `DATABASE_URL` (défaut `./data/lifeos.db`), `APP_TIMEZONE` (défaut `Europe/Paris`).

## Conventions de dates

Détaillées dans `src/lib/time.ts` :

- **Dates calendaires** (`dueDate`, `date`) : `YYYY-MM-DD`, jour local dans `APP_TIMEZONE`.
- **Heures** (`bedtime`, `wakeTime`, `startTime`, `endTime`) : `HH:MM` en heure locale.
- **Instants** (`createdAt`, `deadline`) : ISO 8601 ; l'API exige un fuseau explicite et stocke en UTC.
- **Sommeil** : `date` = jour du coucher (« nuit du X ») ; `durationMinutes` est calculée par le serveur (passage de minuit géré).
- **Blocs** : un bloc ne traverse pas minuit (`endTime > startTime`).

## API

JSON en camelCase. Les erreurs ont la forme `{ "error": { "message", "details?" } }`
(400 validation, 404 introuvable, 409 doublon).

| Ressource | Liste / création | Élément | Filtres de liste |
| --- | --- | --- | --- |
| Tâches | `GET` `POST` `/api/tasks` | `GET` `PATCH` `DELETE` `/api/tasks/:id` | `status` |
| Devoirs | `/api/assignments` | `/api/assignments/:id` | `status` |
| Sommeil | `/api/sleep-logs` | `/api/sleep-logs/:id` | `from`, `to` |
| Blocs | `/api/daily-blocks` | `/api/daily-blocks/:id` | `date` |

Blocs : `category` ∈ `course` · `appointment` · `study` · `task` · `rest` · `routine` ; champs facultatifs
`location` et `reminderMinutesBefore` (1–1440). `externalUid` est en lecture seule (rempli par la synchro).

| Route | Rôle |
| --- | --- |
| `GET` `PATCH /api/settings` | `hyperplanningUrl`, `prepMinutesBeforeFirstEvent` (défaut 90) ; `lastSyncAt` en lecture seule |
| `POST /api/hyperplanning/sync` | Corps facultatif `{ "url"?, "save"? }`. Importe les cours à venir du flux `.ics` (upsert par UID, suppression des cours retirés/annulés ; passé et blocs manuels intacts). Journées entières et `RRULE` ignorées et listées dans `skipped`. |
| `GET /api/today-brief` | Aujourd'hui + demain : `firstEvent` (catégories `course`/`appointment`/`study`/`task`), `wakeUp` (début − préparation), `blocks`, `assignmentsDue` ; plus `urgentAssignments` (non rendus, en retard ou < 72 h) et `upcomingReminders` (rappel < 24 h, bloc pas commencé) |

`PATCH` accepte un sous-ensemble des champs ; l'objet fusionné est revalidé en entier.
Supprimer une tâche ne supprime pas les blocs liés (`linkedTaskId` passe à `null`).

```bash
curl -X POST localhost:3000/api/sleep-logs -H 'content-type: application/json' \
  -d '{"date":"2026-12-20","bedtime":"23:30","wakeTime":"07:15","qualityScore":4}'
```

## Notes

- `agentRules: false` dans `next.config.ts` empêche `next dev` de modifier `AGENTS.md`.
- `better-sqlite3` étant synchrone, chaque `GET` appelle `connection()` pour ne jamais être figé au build (Cache Components).
