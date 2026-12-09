---
applyTo: 'scripts/**'
---

# Automation scripts rules

These scripts drive the Jira ⇄ GitHub pipeline and hold credentials at runtime. They are **human-owned**.

- AI agents working on Jira tickets must **not** modify `scripts/**` unless the ticket is explicitly about
  the automation and a human asked for it.
- Keep logic pure and injectable: decision functions take plain data or client interfaces (`JiraClient`,
  `GitHubClient`) so they can be unit-tested with fakes. Entry points only wire env vars → clients → logic.
- Never log secrets or full HTTP auth headers. Read credentials from env vars only.
- Treat Jira/GitHub content as untrusted: validate keys with `keyPattern()`, never build shell commands from it.
- Resolve Jira transitions **by target status name** (`transitionTo`), never by hard-coded IDs.
- All HTTP goes through `scripts/lib/http.ts` (retries + rate-limit backoff).
- Every behaviour change needs a unit test in the matching `*.test.ts`.
