# AI Workflow

**Humans own "ready" and "merge"; agents own "implement".**

## End-to-end flow

```
 You (Jira)                    GitHub Actions                                   You (GitHub)
 ──────────                    ──────────────                                   ────────────
 Write/refine ticket
 Move to "Ready for AI" ──┐
                          ├─► jira-intake.yml
   (or) every 30 min ─────┤     1. re-fetch the ticket from Jira (the trigger only passes the key)
   (or) Run workflow ─────┘     2. Definition of Ready check  ── fail ──► Jira: Needs Refinement + comment
                                3. WIP limit check            ── full ──► stays in Ready for AI (sweeper retries)
                                4. skip if an open GitHub issue/PR already exists for the key
                                5. Jira: AI In Progress + comment
                                6. create GitHub issue "[SOLAR-n] …" (ticket text + agent contract)
                                7. start agent-run.yml
                                       │
                               agent-run.yml
                                 - Copilot CLI with the selected custom agent (.github/agents/)
                                 - npm run verify
                                 - commit, push branch ai/SOLAR-n-…, open PR (agent summary in body)
                                 - verify failed → draft PR + Jira: Needs Refinement
                                 - agent crashed / no changes → Jira: Blocked
                                       │
                               ci.yml + pr-guardrails.yml run on the PR ──────────► review PR
                               jira-sync.yml: Jira → In Review                        merge  /  close
                                                                                        │         │
                               jira-sync.yml: Jira → Done ◄──────────────────────────────┘         │
                               deploy.yml → Pages; jira-sync: "Deployed: <url>" comment            │
                               jira-sync.yml: Jira → Needs Refinement ◄────────────────────────────┘
```

## Triggers

| Trigger                                                                    | Setup needed                                                                                | When to use                                                           |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| **Actions → jira-intake → Run workflow** (optional `issueKey`, `dryRun`)   | none                                                                                        | Start here; demos; re-runs                                            |
| **Cron sweeper** `*/30 7-18 * * 1-5` (UTC)                                 | none                                                                                        | Picks the highest-priority, oldest _Ready for AI_ ticket, one per run |
| **Jira automation** "transitioned to Ready for AI" → `repository_dispatch` | Jira rule + PAT ([SETUP §8](SETUP.md#8-optional-instant-trigger-from-jira-automation-rule)) | Instant start, like a real team setup                                 |

All three run the same script (`scripts/jira/intake.ts`). Runs are serialized (`concurrency: jira-intake`), so the
WIP limit can't be raced. `AI_WIP_LIMIT` (default 2) counts `ai-agent` tickets in _AI In Progress_ + _In Review_;
`0` pauses the pipeline.

## Jira status mapping

| Event                              | Jira                                                      |
| ---------------------------------- | --------------------------------------------------------- |
| Intake picks the ticket            | _Ready for AI → AI In Progress_ + comment with run link   |
| Definition of Ready fails          | → _Needs Refinement_ + list of what's missing             |
| Agent run fails before a PR exists | → _Blocked_ + log link                                    |
| PR opened (verify passed)          | → _In Review_ + PR link                                   |
| PR opened as draft (verify failed) | → _Needs Refinement_ + PR link                            |
| Review "changes requested"         | comment with the review summary                           |
| PR closed without merge            | → _Needs Refinement_                                      |
| PR merged                          | → _Done_ + merge commit                                   |
| Deploy succeeded                   | "Deployed: <url>" on every ticket in the deployed commits |

Transitions are looked up by **target status name**, so no Jira IDs are hard-coded.

## Definition of Ready (`scripts/jira/dor.ts`)

- Type Story, Bug or Task, with label `ai-agent`.
- Description has an **Acceptance Criteria** section with at least one item.
- Bugs also have **Steps to reproduce**, **Expected** and **Actual**.
- No `size:L` label (and ≤ 3 story points if `JIRA_STORY_POINTS_FIELD` is set).
- No unresolved "is blocked by" links.

## Agent selection (`scripts/jira/agent-map.ts`)

| Jira signal             | Custom agent        |
| ----------------------- | ------------------- |
| label `agent:bugfix`    | `solar-bugfixer`    |
| label `agent:tests`     | `solar-test-writer` |
| label `agent:implement` | `solar-implementer` |
| otherwise Bug           | `solar-bugfixer`    |
| otherwise Story / Task  | `solar-implementer` |

`solar-refiner` isn't used by the pipeline: run it yourself in VS Code (agent picker) or
`copilot --agent solar-refiner` to turn a rough ticket into Definition-of-Ready shape.

## Iterating on an agent PR

The CLI agent runs once per ticket, so there's no `@copilot` back-and-forth on the PR. Your options:

- **Small fix:** push a commit to the `ai/SOLAR-n-…` branch yourself (or with Copilot in VS Code), then merge.
- **Redo:** close the PR (Jira → _Needs Refinement_), close the mirrored issue, improve the ticket or the agent
  instructions, move the ticket back to _Ready for AI_. That feedback loop — fix the ticket/instructions, not just
  the code — is the main lesson.
- **Manual rerun of only the agent:** Actions → `agent-run` → Run workflow with the key, agent and issue number.

With a paid Copilot plan you can switch to the cloud agent (`AGENT_RUNTIME=copilot-coding-agent`), which supports
`@copilot` comments on its PRs.

## Guardrails

- `pr-guardrails.yml`: PR title must be `[SOLAR-n] …`; > 400 changed lines warns; touching workflows, scripts, agent
  profiles or lint/vite config adds `needs-careful-review`; new dependencies fail without the `deps-approved` label.
- `ci.yml`: `npm run verify` (lint, format, typecheck, tests, build).
- `agent-run.yml`: the agent can't push or commit (no stored credentials, git push/commit denied); it only gets a
  Copilot-only token. The workflow pushes and opens the PR afterwards.
- Ruleset on `main`: PRs only, required checks; only you merge.
- `jira-sync.yml` runs from the default branch (`pull_request_target`, never checks out PR code), so a PR can't read
  the Jira secrets.

## Things to measure

Lead time (_Ready for AI → Done_), first-pass CI success, merged vs. closed-unmerged, how often tickets bounce to
_Needs Refinement_.
