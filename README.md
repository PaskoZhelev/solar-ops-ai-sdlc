# ☀️ Solar Ops

[![ci](https://github.com/PaskoZhelev/solar-ops-ai-sdlc/actions/workflows/ci.yml/badge.svg)](https://github.com/PaskoZhelev/solar-ops-ai-sdlc/actions/workflows/ci.yml)
[![deploy](https://github.com/PaskoZhelev/solar-ops-ai-sdlc/actions/workflows/deploy.yml/badge.svg)](https://github.com/PaskoZhelev/solar-ops-ai-sdlc/actions/workflows/deploy.yml)

A deliberately small **solar panel operations** app — sites, inverters, production KPIs, alerts — used to practice an
**AI-driven SDLC**:

> **Jira ticket → GitHub issue → custom AI agent (Copilot CLI) → Pull Request → CI + guardrails → human merge → GitHub Pages deploy → Jira updated**

The app is only the vehicle; the workflow is the point. Start with [docs/SETUP.md](docs/SETUP.md).

**Live:** <https://paskozhelev.github.io/solar-ops-ai-sdlc/>

## Quickstart

Requires Node 24 (see `.nvmrc`).

```sh
npm ci
npm run dev       # http://localhost:5173/solar-ops-ai-sdlc/
npm run verify    # lint + format check + typecheck + tests + build — what CI and agents run
```

## What's in the box

- **App** (`src/`): React + TypeScript + Vite, `HashRouter`, CSS Modules, data in seed JSON + `localStorage` behind a
  `SolarRepository` interface. Dashboard, Sites, Site detail, Settings; Alerts and Maintenance are "coming soon"
  placeholders for the backlog.
- **Automation** (`.github/workflows/`, `scripts/`): Jira intake (manual / every 30 min / optional Jira webhook),
  Definition of Ready check, WIP limit, Copilot CLI agent run with custom agents, PR guardrails, Jira status sync,
  Pages deploy. `scripts/` has its own small unit tests because it's the part that must not silently break.
- **Agent context**: [`.github/copilot-instructions.md`](.github/copilot-instructions.md),
  [path-scoped instructions](.github/instructions/), [custom agents](.github/agents/), [`AGENTS.md`](AGENTS.md).

## Docs

- [Setup](docs/SETUP.md) — step-by-step checklist (GitHub, tokens, Jira, first run)
- [AI workflow](docs/AI-WORKFLOW.md) — how a ticket flows, triggers, agent selection
- [Architecture](docs/ARCHITECTURE.md) — app layers and extension points
- [Runbook](docs/RUNBOOK.md) — when something gets stuck
