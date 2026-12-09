# Architecture

Solar Ops is a static single-page app with no backend. All state lives in the browser.

## Layers

```
┌──────────────────────────────────────────────────────────────┐
│ app/          App shell: providers, HashRouter, routes, nav  │
├──────────────────────────────────────────────────────────────┤
│ features/*    Pages (thin) + selectors/sorting (pure logic)  │
│ components/   Reusable presentational components             │
├──────────────────────────────────────────────────────────────┤
│ domain/       types.ts + calculations.ts (pure functions)    │
│ lib/          format.ts, dates.ts, useAsync.ts               │
├──────────────────────────────────────────────────────────────┤
│ data/         SolarRepository interface + implementations    │
│               seed/*.json, RepositoryContext                 │
└──────────────────────────────────────────────────────────────┘
```

Dependency direction is **downwards only**: features may import components, domain, lib and data;
domain imports nothing but its own types; data imports domain types.

| Folder                 | Responsibility                                                                        |
| ---------------------- | ------------------------------------------------------------------------------------- |
| `src/app/`             | `App.tsx` (providers + `HashRouter`), `routes.tsx`, `Layout.tsx`, `navigation.ts`     |
| `src/features/<name>/` | One folder per feature. Page components + `selectors.ts`/`sorting.ts`                 |
| `src/components/`      | `KpiCard`, `StatusBadge`, `DataTable` (sortable headers), `ComingSoon`, `AsyncStatus` |
| `src/domain/`          | Domain model (`types.ts`) and pure business functions (`calculations.ts`)             |
| `src/lib/`             | Formatting, ISO-date helpers, `useAsync` data-loading hook                            |
| `src/data/`            | `SolarRepository`, `LocalStorageRepository`, `InMemoryRepository`, seed data          |

## Data flow

```
seed/*.json ──createSeedData(today)──► SolarData ──► LocalStorageRepository ("solar-ops:v1")
                                                        │  (async SolarRepository API)
                                     RepositoryProvider ┘
                                                        ▼
Page component ── useRepository() + useAsync(load) ──► selectors / calculations ──► components
```

- The repository API is **Promise-based** so an HTTP implementation can replace `LocalStorageRepository` later
  without touching pages.
- Production readings are stored in the seed as `daysAgo` offsets and materialised to ISO dates when the data is
  seeded, so the demo always has "recent" production. Settings → **Reset demo data** re-seeds.
- `InMemoryRepository` is a non-persistent implementation, handy for previews or future tests.

## Domain model

`Site` (with `Inverter[]`), `ProductionReading`, `Alert`, and `MaintenanceTask` (seeded, no UI yet). See
[`src/domain/types.ts`](../src/domain/types.ts).

## Extension points

### Add a page

1. Create `src/features/<feature>/<Feature>Page.tsx` (+ `.module.css`).
2. Put derived data logic in `src/features/<feature>/selectors.ts` (pure functions).
3. Register the route in [`src/app/routes.tsx`](../src/app/routes.tsx) — replace the `ComingSoon` element if one exists.
4. Add/adjust the nav entry in [`src/app/navigation.ts`](../src/app/navigation.ts) (remove `soon: true`).

### Add a repository method

1. Add the method to the `SolarRepository` interface in [`src/data/repository.ts`](../src/data/repository.ts).
2. Implement it once in `DocumentRepository` (shared by `LocalStorageRepository` and `InMemoryRepository`) using
   `this.read()` / `this.write(data)`. Return `structuredClone`d data.
3. If new persisted fields are added, keep them optional or bump `STORAGE_KEY` (e.g. `solar-ops:v2`).

### Add a KPI or calculation

Add a pure function to `src/domain/calculations.ts` (or a feature selector), then render it with
`KpiCard`.

### Theming

All colors/spacing are CSS variables in [`src/styles/tokens.css`](../src/styles/tokens.css). A theme can override
them under a selector such as `[data-theme='dark']`.

## Build & deploy

- Vite `base` comes from `BASE_PATH` (default `/solar-ops-ai-sdlc/`); `deploy.yml` sets it from
  `actions/configure-pages` so it follows the repo name / custom domain.
- The app version (`package.json#version`) is injected as `__APP_VERSION__` and shown in the top bar.
- `HashRouter` keeps deep links working on GitHub Pages (no server-side rewrites).

## Automation code (`scripts/`)

| Module                       | Role                                                                  |
| ---------------------------- | --------------------------------------------------------------------- |
| `scripts/lib/http.ts`        | fetch wrapper: retries, `Retry-After` / GitHub rate-limit backoff     |
| `scripts/lib/github.ts`      | GitHub REST client (issues, Copilot assignment, comments, compare, …) |
| `scripts/jira/client.ts`     | Jira Cloud REST v3 client (search/jql, transitions by name, comments) |
| `scripts/jira/adf.ts`        | Atlassian Document Format ⇄ Markdown/text                             |
| `scripts/jira/dor.ts`        | Definition of Ready validator (pure)                                  |
| `scripts/jira/agent-map.ts`  | Jira labels/type → custom agent                                       |
| `scripts/jira/issue.ts`      | Normalise Jira issue; render the mirrored GitHub issue                |
| `scripts/jira/intake.ts`     | Entry point for `jira-intake.yml`                                     |
| `scripts/jira/sync.ts`       | Entry point for `jira-sync.yml`                                       |
| `scripts/jira/transition.ts` | Small CLI used by `agent-run.yml`                                     |
| `scripts/guardrails/*`       | PR guardrail rules + entry point for `pr-guardrails.yml`              |

Decision logic is pure and dependency-injected (clients are interfaces), so it is unit-tested with fakes; entry
points only wire environment variables to clients.
