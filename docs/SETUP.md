# Setup checklist

Do these in order. Each step says how to check it worked. Budget: ~1 hour.

> API details verified on **2026-12-08/09** against official docs — see [Verified API notes](#verified-api-notes).

## How the pieces fit (30-second version)

```
Jira ticket ──(you move it to "Ready for AI")──► jira-intake.yml ──► GitHub issue ──► agent-run.yml
                                                  (checks the ticket)                (Copilot CLI + custom agent)
                                                                                           │
Jira "Done" ◄── jira-sync.yml ◄── you merge ◄── CI + PR checks ◄── Pull request ◄──────────┘
```

`jira-intake` can be started three ways — you only **need** the first one to begin:

1. **Manually** — Actions → `jira-intake` → Run workflow (optionally with a ticket key).
2. **Automatically every 30 min** on weekdays (built in, nothing to set up) — picks the top ticket in _Ready for AI_.
3. **Instantly** when you move a ticket — needs the optional Jira automation rule in step 8.

The agent runs with **GitHub Copilot CLI inside GitHub Actions**, which is included in **Copilot Free**. (The Copilot
cloud agent — "assign the issue to Copilot" — needs a paid plan; it's kept as an optional runtime, see the end.)

---

## 1. Push the code

Create the empty repo `PaskoZhelev/solar-ops-ai-sdlc` on GitHub first (public = free Actions minutes), then:

```sh
git init -b main
git add .
git commit -m "Initial Solar Ops scaffold"
git remote add origin https://github.com/PaskoZhelev/solar-ops-ai-sdlc.git
git push -u origin main
```

`SOLAR-OPS-DESIGN.md` and `.local/` are git-ignored and stay on your machine.

✅ The `ci` workflow runs green on the first push.

## 2. GitHub Pages

- [ ] **Settings → Pages → Source: GitHub Actions.**
- [ ] **Actions → deploy → Run workflow.**

✅ <https://paskozhelev.github.io/solar-ops-ai-sdlc/> shows the dashboard.

## 3. Branch protection (ruleset on `main`)

**Settings → Rules → Rulesets → New branch ruleset**, target: default branch.

- [ ] Block force pushes, restrict deletions.
- [ ] Require a pull request before merging — **required approvals: 0** (you can't approve PRs opened with your own
      token; you still decide every merge yourself).
- [ ] Require status checks: `build-test` and `pr-guardrails` (they show up in the picker after they ran once — add
      them after your first agent PR if they're not listed yet).

### 3b. Allow `pull_request_target` for jira-sync

Since 2026-12-02 GitHub blocks `pull_request_target` in public repos by default, so `jira-sync` runs end as
`startup_failure`. `jira-sync` needs this event: the workflow and scripts are always taken from `main`, so code in a PR
never runs with your Jira secrets. It never checks out PR code.

**Settings → Actions → Policies → New policy**:

- [ ] Name: `allow-jira-sync-pull_request_target`, enforcement **Active**.
- [ ] Target: this repository, workflow `.github/workflows/jira-sync.yml` only.
- [ ] **Restrict events** → allow `pull_request_target`, `pull_request_review`, `workflow_run`.

✅ The next PR open/merge shows a green `jira-sync` run (check **Policy insights** if it's still blocked).

## 4. Tokens (GitHub)

Create two **fine-grained personal access tokens** at <https://github.com/settings/personal-access-tokens/new>,
expiry ≤ 90 days:

| Token               | Repository access        | Permissions                                             | Used for                                                       |
| ------------------- | ------------------------ | ------------------------------------------------------- | -------------------------------------------------------------- |
| **AGENT_CLI_TOKEN** | Public repositories      | Account → **Copilot Requests**                          | Lets Copilot CLI run in Actions on your Copilot Free allowance |
| **AGENT_PR_TOKEN**  | Only `solar-ops-ai-sdlc` | **Contents** R/W, **Pull requests** R/W, **Issues** R/W | Pushes the agent branch and opens the PR so CI + Jira sync run |

They're separate on purpose: the agent process only ever sees the Copilot-only token.

> `AGENT_PR_TOKEN` is optional but recommended. Without it the PR is opened by the built-in token, and GitHub then does
> **not** run CI on it automatically (you'd have to push a commit to the branch to get checks).

## 5. Jira (free plan is fine)

1. [ ] Create a Jira Cloud project with key **`SOLAR`** (Kanban is simplest).
2. [ ] **Statuses** — names must match exactly (the scripts look transitions up by status name):
       `Backlog`, `Ready for AI`, `AI In Progress`, `In Review`, `Done`, `Needs Refinement`, `Blocked`.
       In the workflow editor, tick **"Allow all statuses to transition to this one"** on every status — that's all
       the transition setup you need.
3. [ ] **API token**: <https://id.atlassian.com/manage-profile/security/api-tokens> → _Create API token_ (the classic
       one, not "with scopes" — simpler). Test it:
       `curl -u "you@example.com:<token>" https://<site>.atlassian.net/rest/api/3/myself`
4. [ ] **Backlog**: import `.local/jira-backlog.csv` (**Jira settings → System → External system import → CSV**; map
       Summary, Issue Type, Priority, Description, Labels), or copy tickets from `.local/jira-backlog.md` by hand.
       Then link **SOLAR-14 "is blocked by" SOLAR-7**. Check the keys came out as SOLAR-1 … SOLAR-15.

## 6. GitHub secrets & variables

**Settings → Secrets and variables → Actions.**

| Name              | Kind     | Value                          |
| ----------------- | -------- | ------------------------------ |
| `JIRA_BASE_URL`   | Variable | `https://<site>.atlassian.net` |
| `JIRA_USER_EMAIL` | Secret   | your Atlassian email           |
| `JIRA_API_TOKEN`  | Secret   | token from step 5.3            |
| `AGENT_CLI_TOKEN` | Secret   | token from step 4              |
| `AGENT_PR_TOKEN`  | Secret   | token from step 4              |

Optional variables: `AI_WIP_LIMIT` (default `2`, `0` = pause), `JIRA_PROJECT_KEY` (default `SOLAR`),
`JIRA_STORY_POINTS_FIELD` (e.g. `customfield_10016`, enables the story-points check).

## 7. First end-to-end run (manual trigger)

1. [ ] **Dry run:** Actions → `jira-intake` → Run workflow, leave key blank, tick **dryRun**.
       ✅ Job summary says "No tickets in Ready for AI".
2. [ ] **Rejection path:** move **SOLAR-15** to _Ready for AI_, run `jira-intake` with key `SOLAR-15`.
       ✅ Jira moves it to _Needs Refinement_ with a comment listing what's missing.
3. [ ] **Happy path:** move **SOLAR-1** to _Ready for AI_, run `jira-intake` with key `SOLAR-1`.
       ✅ Jira → _AI In Progress_; GitHub issue `[SOLAR-1] …` appears; an `agent-run` workflow starts
       (≈ 5–15 min); a PR `[SOLAR-1] …` opens; Jira → _In Review_.
4. [ ] **Review & merge** the PR (read the agent summary in the PR body; CI must be green).
       ✅ Jira → _Done_; after `deploy` finishes, Jira gets a "Deployed: …" comment.

Want changes instead of merging? Push fixes to the branch yourself, or close the PR — Jira goes to
_Needs Refinement_; improve the ticket and move it back to _Ready for AI_ to rerun the agent.

## 8. Optional: instant trigger from Jira (automation rule)

Without this, tickets are still picked up by the 30-minute sweeper or your manual run. Jira's free plan includes a
limited number of automation runs per month, which is plenty here.

Create a third fine-grained PAT: only this repo, **Contents: read & write** (required for `repository_dispatch`).

**Project settings → Automation → Create rule:**

- Trigger: **Issue transitioned** → to **Ready for AI**
- Condition: **Labels** contains `ai-agent`
- Action: **Send web request**
  - URL: `https://api.github.com/repos/PaskoZhelev/solar-ops-ai-sdlc/dispatches`, method `POST`
  - Headers: `Authorization: Bearer <PAT>` (hidden), `Accept: application/vnd.github+json`,
    `X-GitHub-Api-Version: 2022-11-28`
  - Body (custom data): `{"event_type":"jira-ticket-ready","client_payload":{"issueKey":"{{issue.key}}"}}`

✅ Moving a ticket to _Ready for AI_ starts `jira-intake` within seconds (check the rule's audit log if not).

## Copilot Free limits

- Each agent run consumes GitHub AI Credits from your Free allowance; Free uses **auto model selection only**.
  Watch usage at <https://github.com/settings/copilot>. Keep `AI_WIP_LIMIT` at 1–2 and pick small tickets.
- When the allowance runs out, `agent-run` fails and Jira goes to _Blocked_ with a link to the log.

## Optional: Copilot cloud agent (paid plans)

With Copilot Pro or higher you can set variable `AGENT_RUNTIME=copilot-coding-agent`. Intake then assigns the issue to
Copilot with the custom agent instead of running `agent-run.yml`. This needs a secret `COPILOT_ASSIGN_TOKEN`
(fine-grained PAT, this repo: Metadata R; Actions, Contents, Issues, Pull requests R/W) and the cloud agent enabled
in **Settings → Copilot → Cloud agent**. Iterate by commenting `@copilot …` on its PR.

## Verified API notes

| Area                                      | What we rely on                                                                                                                                                                       | Source (checked 2026-12-08/09)                                                                            |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Copilot plans                             | Copilot CLI included in all plans incl. Free; Copilot in the cloud (cloud agent) requires a paid plan                                                                                 | docs.github.com → _Plans for GitHub Copilot_                                                              |
| Copilot CLI in Actions                    | `npm i -g @github/copilot`; auth via `COPILOT_GITHUB_TOKEN` = fine-grained PAT with **Copilot Requests**; `copilot -p … --agent <name> --allow-tool … --deny-tool … --no-ask-user -s` | docs.github.com → _Automating tasks with Copilot CLI and GitHub Actions_, _CLI programmatic reference_    |
| Custom agents                             | `.github/agents/*.agent.md`, front matter `name`, `description` (required), `tools`                                                                                                   | docs.github.com → _Custom agents configuration_                                                           |
| Workflow triggers                         | Events from `GITHUB_TOKEN` don't start workflows, except `workflow_dispatch` / `repository_dispatch`                                                                                  | docs.github.com → _Triggering a workflow_                                                                 |
| `pull_request_target` policy              | Blocked by default in public repos since 2026-12-02; allow it with a repository Actions policy (Settings → Actions → Policies → Restrict events)                                      | docs.github.com → _Securely using pull_request_target_, _Governing execution of GitHub Actions workflows_ |
| Cloud agent assignment (optional runtime) | `POST /repos/{o}/{r}/issues/{n}/assignees` with `copilot-swe-agent[bot]` + `agent_assignment.custom_agent`                                                                            | docs.github.com → _Using Copilot cloud agent via the API_ (preview)                                       |
| Jira search                               | `POST /rest/api/3/search/jql`                                                                                                                                                         | developer.atlassian.com → _Issue search_                                                                  |
| Jira transitions                          | `GET/POST /rest/api/3/issue/{key}/transitions`, matched by target status name                                                                                                         | developer.atlassian.com                                                                                   |
| Jira tokens                               | Expire ≤ 1 year; scoped tokens need `https://api.atlassian.com/ex/jira/{cloudId}` (then also set `JIRA_SITE_URL`)                                                                     | support.atlassian.com → _Manage API tokens_                                                               |
