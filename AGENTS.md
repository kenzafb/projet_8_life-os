# Règles du Projet : LifeOS (Agenda Étudiant & Cockpit Quotidien)

## Objectif
Application web personnelle ultra-claire, pensée pour être consultée sur téléphone le soir (pour régler son réveil) et le matin au réveil. Zéro surcharge visuelle.

## Stack Technique
- **Framework :** Next.js 16 (App Router) + TypeScript
- **Base de données :** SQLite locale (`better-sqlite3` + Drizzle ORM)
- **UI / Style :** Tailwind CSS 4 — design éditorial clair, très aéré, haute lisibilité mobile & desktop (fond blanc cassé / pierre, accents doux, typographie nette, zéro thème sombre néon).
- **Validation :** Zod 4

## Périmètre fonctionnel prioritaire (V1)
1. **Synchronisation Hyperplanning (iCal `.ics`) :**
   - Paramètre pour enregistrer une URL Hyperplanning (flux `.ics`).
   - Route API `POST /api/hyperplanning/sync` qui récupère, parse le flux `.ics` et synchronise les cours dans `daily_blocks` (avec catégorie `course`, salle/lieu et identifiant externe pour éviter les doublons lors des resynchronisations).
2. **Agenda unifié & Indicateur de réveil :**
   - Vue chronologique claire fusionnant cours Hyperplanning, rendez-vous perso et créneaux de révision.
   - Carte « Demain / Aujourd'hui » affichant l'heure du premier événement et calculant automatiquement l'heure de réveil conseillée (selon un délai de préparation configurable, ex. 1h30 avant).
3. **Devoirs reliés à l'agenda (`assignments`) :**
   - Liste épurée des devoirs par matière et échéance, avec bouton « Planifier dans mon agenda » qui crée un `daily_block` lié.
4. **To-do list légère (`tasks`) & Rappels :**
   - Ajout rapide en 1 ligne.
   - Système de rappels (notifications Web/PWA + bannière des prochains rappels à venir).
5. **Sommeil (`sleep_logs`) :**
   - Table conservée en base pour plus tard, **masquée de l'interface V1** pour garder l'app épurée.

## Contraintes techniques existantes (à respecter strictement)
- Timezone par défaut : `Europe/Paris` (`src/lib/time.ts`). Dates en `YYYY-MM-DD`, heures en `HH:MM`, deadlines en UTC.
- Toujours appeler `connection()` dans les Server Components / routes GET lisant SQLite.
- Mettre à jour l'avancement ci-dessous après chaque étape.

## État d'avancement
- [x] Initialisation Next.js 16 + SQLite (Drizzle)
- [x] Schéma de base de données et seed de données de test
- [x] Sync Hyperplanning (.ics) + extension schéma : table `settings`, colonnes `location` / `external_uid` / `reminder_minutes_before`, catégories `course` & `appointment`, routes `POST /api/hyperplanning/sync`, `GET|PATCH /api/settings`, `GET /api/today-brief`
- [x] Interface épurée mobile-first (Aujourd'hui/Demain + Réveil, Agenda, Devoirs, To-do & Rappels)
- [x] Sync Hyperplanning par scraping de l'espace invités (Playwright, `src/lib/hyperplanning-scraper.ts`) : réglages `hp_sync_mode` / `hp_invite_url` / `hp_formation` / `hp_group`, `POST /api/hyperplanning/sync` avec `mode`, script `npm run hp:sync`, choix de la source dans `/reglages`
