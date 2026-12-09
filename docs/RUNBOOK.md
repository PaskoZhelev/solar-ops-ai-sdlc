# Runbook

Every workflow writes a **job summary** on its Actions run page — start there.

## Quick reference

| Symptom                                        | First check                                                              |
| ---------------------------------------------- | ------------------------------------------------------------------------ |
| Ticket in _Ready for AI_ but nothing happens   | Run `jira-intake` manually; check its summary (WIP limit? wrong status?) |
| Ticket bounced to _Needs Refinement_ by intake | The Jira comment lists the missing items                                 |
| Ticket stuck in _AI In Progress_               | The `agent-run` workflow run (still running? failed?)                    |
| Ticket in _Blocked_                            | `agent-run` log: Copilot token/allowance, or agent made no changes       |
| Agent PR has no CI checks                      | `AGENT_PR_TOKEN` missing → push any commit to the branch to trigger CI   |
| `pr-guardrails` failing                        | The guardrail comment on the PR                                          |
| Jira not moving to _Done_                      | `jira-sync` run for the merge; Jira status names                         |

## Intake didn't start

- **Manual/cron:** Actions → `jira-intake` → Run workflow with the key. Scheduled runs can be delayed by GitHub and
  stop after 60 days without repo activity (re-enable in the Actions tab).
- **Jira automation:** rule audit log → web request status. `401/403` = PAT expired or lacks Contents R/W; `404` = wrong
  repo URL; `422` = bad JSON body. The ticket must have the `ai-agent` label.

## `agent-run` failed (ticket _Blocked_)

1. Open the run linked in the Jira comment.
2. **Copilot CLI auth / quota errors:** `AGENT_CLI_TOKEN` expired, missing the _Copilot Requests_ permission, or the
   Copilot Free allowance is used up (check <https://github.com/settings/copilot>).
3. **"Agent produced no changes":** the ticket was probably unclear — refine it.
4. **Push / PR errors:** `AGENT_PR_TOKEN` expired or lacks Contents / Pull requests / Issues write.
5. **Retry:** close the mirrored GitHub issue (an open `jira:SOLAR-n` issue makes intake skip the ticket), move the
   ticket back to _Ready for AI_, run `jira-intake` with the key. Or rerun just the agent: Actions → `agent-run` →
   Run workflow (key, agent, issue number).

## Agent PR failing CI

- Reproduce locally: `git fetch origin && git checkout ai/SOLAR-n-… && npm ci && npm run verify`.
- Fix it yourself (`npm run lint:fix` solves most lint/format failures) and push, or close the PR and rerun the ticket.
- Same failure keeps coming back? Improve `.github/copilot-instructions.md` or the agent profile.

## `pr-guardrails` failing

- **Title:** rename the PR to `[SOLAR-n] Summary`.
- **New dependencies:** add the `deps-approved` label if intended, otherwise remove the dependency.
- **`needs-careful-review`:** informational — the PR touches workflows, scripts, agent profiles or lint/vite config.

## Jira not syncing

- `jira-sync` run shows **startup_failure** on PR events: GitHub's default policy blocks `pull_request_target` in
  public repos. Add the allow policy from [SETUP §3b](SETUP.md#3b-allow-pull_request_target-for-jira-sync).
- `jira-sync` couldn't find a key: the PR title must start with `[SOLAR-n]` (agent PRs always do).
- Warning `→ "Done": unavailable`: your Jira workflow lacks that transition — enable "Allow all statuses to transition
  to this one" on the target status.

## Rotating tokens

| Token                               | Where            | Max lifetime             |
| ----------------------------------- | ---------------- | ------------------------ |
| `JIRA_API_TOKEN`                    | GitHub secret    | 1 year (Atlassian limit) |
| `AGENT_CLI_TOKEN`, `AGENT_PR_TOKEN` | GitHub secrets   | 90 days recommended      |
| PAT in the Jira automation rule     | Jira rule header | 90 days recommended      |

Create the new token with the same permissions → update the secret → run `jira-intake` with `dryRun` → revoke the old one.

## Pausing

- Soft: set variable `AI_WIP_LIMIT=0` (tickets wait in _Ready for AI_).
- Hard: disable the `jira-intake` workflow (Actions → jira-intake → ⋯ → Disable) and the Jira rule.
