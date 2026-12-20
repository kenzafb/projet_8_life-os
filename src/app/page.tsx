const resources = [
  { name: "Tâches", path: "/api/tasks", filters: "?status=todo|doing|done" },
  { name: "Devoirs", path: "/api/assignments", filters: "?status=pending|in_progress|submitted" },
  { name: "Journal de sommeil", path: "/api/sleep-logs", filters: "?from=YYYY-MM-DD&to=YYYY-MM-DD" },
  { name: "Blocs de la journée", path: "/api/daily-blocks", filters: "?date=YYYY-MM-DD" },
] as const;

export default function Home() {
  return (
    <main className="mx-auto w-full max-w-2xl px-6 py-16">
      <h1 className="text-3xl font-semibold tracking-tight">LifeOS</h1>
      <p className="mt-2 text-zinc-600">
        Socle en place : base SQLite locale et API CRUD. Les vues arrivent ensuite.
      </p>

      <h2 className="mt-10 text-sm font-medium uppercase tracking-wide text-zinc-500">API</h2>
      <ul className="mt-3 divide-y divide-zinc-200 rounded-lg border border-zinc-200 bg-white">
        {resources.map((r) => (
          <li key={r.path} className="px-4 py-3">
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-medium">{r.name}</span>
              {/* Lien vers un Route Handler : <a> natif, pas <Link> (cf. doc Next.js). */}
              {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
              <a href={r.path} className="font-mono text-sm text-blue-700 underline-offset-2 hover:underline">
                {r.path}
              </a>
            </div>
            <p className="mt-1 font-mono text-xs text-zinc-500">
              GET, POST · {r.path}/:id GET, PATCH, DELETE · filtres {r.filters}
            </p>
          </li>
        ))}
      </ul>
    </main>
  );
}
