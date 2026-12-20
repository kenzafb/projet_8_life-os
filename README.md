# LifeOS

Cockpit quotidien pour étudiant·e, pensé pour le téléphone : on l'ouvre le soir pour régler son réveil, et le matin pour voir sa journée.

LifeOS réunit dans une seule vue chronologique les cours (synchronisés depuis Hyperplanning), les rendez-vous perso, les créneaux de révision, les devoirs et une to-do légère. Il calcule aussi l'heure de réveil conseillée à partir du premier engagement de la journée.

Application personnelle, 100 % locale : les données restent dans une base SQLite sur votre machine.

## Fonctionnalités

- **Cockpit Aujourd'hui / Demain** : premier événement, heure de réveil conseillée (début − temps de préparation configurable, 1 h 30 par défaut), blocs du jour, devoirs urgents et rappels imminents. Le soir, la carte bascule automatiquement sur le lendemain.
- **Synchronisation Hyperplanning**, deux sources au choix :
  - **Flux iCal** (`.ics` / `webcal://`) : un parseur RFC 5545 maison, sans dépendance ;
  - **Espace invités** : si l'établissement ne publie pas de flux, un navigateur Playwright local sélectionne la formation et le groupe, puis lit la semaine en cours et les deux suivantes.
- **Agenda unifié** : vue jour / semaine qui fusionne cours, rendez-vous, révisions et tâches, avec salle et rappel par bloc.
- **Devoirs** par matière et échéance, avec « Planifier dans mon agenda » qui crée un bloc lié.
- **To-do** en ajout rapide sur une ligne, et **rappels** par notifications navigateur, plus une bannière des prochains rappels.

## Stack technique

| Domaine | Choix |
| --- | --- |
| Framework | Next.js 16 (App Router, Cache Components), React 19 |
| Langage | TypeScript (strict) |
| Style | Tailwind CSS 4, design éditorial clair, mobile-first |
| Données | SQLite (`better-sqlite3`) + Drizzle ORM, migrations versionnées dans `drizzle/` |
| Validation | Zod 4, en entrée de chaque route API |
| Scraping | Playwright (Chromium headless), chargé uniquement à la demande |

## Choix techniques notables

**Fuseau horaire strict (Europe/Paris).** Les jours calendaires sont stockés en `YYYY-MM-DD`, les heures en `HH:MM` locales et les échéances en instants UTC. Toutes les conversions passent par `src/lib/time.ts`, qui gère les changements d'heure été/hiver. L'app ne dépend jamais du fuseau du navigateur ni du serveur : une échéance ne bouge pas si le téléphone est réglé sur un autre fuseau.

**Synchronisation idempotente.** Chaque cours importé porte un identifiant externe : l'UID iCal, ou `hp-scrape:<date>:<début>:<matière>` en mode scraping. Une resynchronisation met à jour les cours modifiés et supprime ceux qui ont disparu de la source. Elle ne touche jamais :

- aux blocs saisis à la main ;
- aux cours passés ;
- aux champs choisis par l'utilisateur (fait / à faire, rappel, tâche liée).

Les deux sources partagent la même transaction d'écriture (`commitCourseSync`).

**Garde-fou anti-flux vide.** Si la source ne renvoie aucun cours alors que des cours sont déjà importés, la synchronisation est annulée sans rien écrire. Une panne côté Hyperplanning ne vide donc pas l'agenda.

**Architecture.**

- Les routes API sont fines : la logique est dans `src/lib`, testable hors de Next.js.
- Les lectures SQLite appellent `connection()` pour ne jamais être figées au build.
- L'interface est mobile-first, avec le cockpit, l'agenda, les devoirs et les réglages.
- La table `sleep_logs` est conservée en base pour une version ultérieure, mais masquée de l'interface.

## Installation

Prérequis : Node.js 20 ou plus récent.

```bash
npm install
npm run db:migrate   # crée data/lifeos.db et applique les migrations
npm run db:seed      # facultatif : données d'exemple relatives à aujourd'hui
npm run dev          # http://localhost:3000
```

Variables d'environnement facultatives :

- `DATABASE_URL` : chemin de la base (défaut `./data/lifeos.db`) ;
- `APP_TIMEZONE` : fuseau de l'app (défaut `Europe/Paris`).

| Script | Rôle |
| --- | --- |
| `dev` / `build` / `start` | Serveur de développement, build et serveur de production |
| `typecheck` / `lint` | Vérifications TypeScript et ESLint |
| `db:generate` / `db:migrate` | Génère / applique une migration après modification de `src/db/schema.ts` |
| `db:seed` / `db:reset` | Données d'exemple / base remise à zéro |
| `db:studio` | Explorateur Drizzle Studio |
| `hp:sync` | Synchronisation Hyperplanning en ligne de commande |

## Configurer Hyperplanning

Dans **Réglages**, choisissez la source :

- **Flux .ics** : collez l'URL iCal fournie par votre établissement. Elle est stockée localement et n'est jamais réaffichée en clair.
- **Espace invités** : renseignez la formation et le groupe exactement comme ils apparaissent sur Hyperplanning, ainsi que l'adresse de l'espace invités. Le navigateur Chromium de Playwright doit être installé une fois :

  ```bash
  npx playwright install chromium
  npm run hp:sync -- --dry-run   # vérifie la lecture sans rien écrire en base
  ```

`npm run hp:sync` utilise la source enregistrée. Options disponibles :

- `--mode=ics|scrape` : force une source ;
- `--dry-run` : affiche les cours lus sans rien écrire (mode `scrape`) ;
- `--headed` : affiche la fenêtre du navigateur, pour déboguer.

Le script renvoie un code non nul en cas d'échec.

### Automatisation avec cron

Pour synchroniser chaque jour à 6 h et à 20 h, ajoutez cette ligne via `crontab -e` :

```cron
0 6,20 * * * cd /chemin/vers/life-os && npm run hp:sync >> data/hp-sync.log 2>&1
```

Un timer systemd fonctionne de la même façon : il suffit d'exécuter `npm run hp:sync` depuis la racine du projet.

> Le mode « Espace invités » dépend de la structure de la page Hyperplanning. Si elle change, la synchronisation échoue avec un message explicite, sans effacer de cours.

## API

Toutes les routes sont en JSON camelCase. Les erreurs ont la forme `{ "error": { "message", "details?" } }` (400 validation, 404 introuvable, 409 conflit, 422 formation ou groupe inconnu, 502 source injoignable).

| Route | Rôle |
| --- | --- |
| `GET` `POST /api/{tasks,assignments,daily-blocks,sleep-logs}` | Liste (filtres `status`, `date`, `from`/`to`) et création |
| `GET` `PATCH` `DELETE /api/<ressource>/:id` | Lecture, mise à jour partielle (l'objet fusionné est revalidé) et suppression |
| `GET` `PATCH /api/settings` | Source de synchro, URL `.ics`, espace invités, formation, groupe, temps de préparation |
| `POST /api/hyperplanning/sync` | `{ mode?, url?, inviteUrl?, formation?, group?, save? }` : renvoie un rapport (créés, mis à jour, inchangés, supprimés, ignorés) |
| `GET /api/today-brief` | Données du cockpit pour aujourd'hui et demain |

## Structure

```text
src/
  app/            pages (cockpit, agenda, devoirs, réglages) et routes API
  components/     vues et modales de l'interface
  db/             schéma Drizzle et connexion SQLite
  lib/            logique métier : temps, brief, iCal, synchro, scraper, réglages, validation
scripts/          seed et synchronisation en ligne de commande
drizzle/          migrations SQL
```

---

Projet personnel, sans lien avec Index Education, éditeur d'Hyperplanning.
