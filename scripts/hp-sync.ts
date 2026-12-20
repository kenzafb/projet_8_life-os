/**
 * Synchronisation Hyperplanning en ligne de commande (cron / timer systemd).
 *
 *   npm run hp:sync                     # mode enregistré dans les réglages (ics ou scrape)
 *   npm run hp:sync -- --mode=scrape    # force un mode
 *   npm run hp:sync -- --dry-run        # scraping seul : affiche les cours, n'écrit rien
 *   npm run hp:sync -- --headed         # scraping avec fenêtre visible (débogage)
 *
 * Code de sortie : 0 si succès, 1 en cas d'erreur (message sur stderr).
 */
import { HttpError } from "@/lib/api";
import { syncHyperplanning } from "@/lib/hyperplanning";
import { courseTitle, scrapeHyperplanning, syncHyperplanningScrape } from "@/lib/hyperplanning-scraper";
import { getSettings, SYNC_MODES, type SyncMode } from "@/lib/settings";

function parseArgs(argv: string[]) {
  const flags = new Set(argv.filter((a) => !a.includes("=")));
  const mode = argv.find((a) => a.startsWith("--mode="))?.split("=")[1];
  if (mode !== undefined && !SYNC_MODES.includes(mode as SyncMode)) {
    throw new Error(`--mode doit valoir ${SYNC_MODES.join(" ou ")}`);
  }
  return { mode: mode as SyncMode | undefined, dryRun: flags.has("--dry-run"), headed: flags.has("--headed") };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const settings = getSettings();
  const mode = args.mode ?? settings.hp_sync_mode;

  if (mode === "ics") {
    if (args.dryRun) throw new Error("--dry-run n'est disponible qu'en mode scrape");
    if (!settings.hyperplanning_url) throw new Error("Aucune URL .ics enregistrée (Réglages ou PATCH /api/settings)");
    const report = await syncHyperplanning(settings.hyperplanning_url);
    console.log(JSON.stringify({ mode, ...report }, null, 2));
    return;
  }

  const { hp_invite_url: inviteUrl, hp_formation: formation, hp_group: group } = settings;
  if (!formation || !group) throw new Error("Formation et groupe Hyperplanning à renseigner dans les Réglages");
  const options = { inviteUrl, formation, group, headless: !args.headed };

  if (args.dryRun) {
    const result = await scrapeHyperplanning(options);
    for (const c of result.courses) {
      console.log(`${c.date} ${c.startTime}-${c.endTime}  ${courseTitle(c)}${c.rooms.length ? `  @ ${c.rooms.join(", ")}` : ""}`);
    }
    console.log(JSON.stringify({ weeks: result.weeks, itemsRead: result.itemsRead, invalid: result.invalid, until: result.until }, null, 2));
    return;
  }

  const report = await syncHyperplanningScrape(options);
  console.log(JSON.stringify({ mode, ...report }, null, 2));
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    const message = error instanceof HttpError || error instanceof Error ? error.message : String(error);
    console.error(`hp:sync : ${message}`);
    process.exit(1);
  },
);
