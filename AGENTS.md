# AGENTS.md

Instructions for any AI coding agent (Copilot, Claude, Codex, Cursor, …) working in this repository.

- **Read [`.github/copilot-instructions.md`](.github/copilot-instructions.md) first** — it is the source of truth
  for stack, conventions, testing rules and forbidden actions. Path-specific rules live in
  [`.github/instructions/`](.github/instructions/).
- Architecture and extension points: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).
- Before finishing, run:

  ```sh
  npm run verify
  ```

  and make it pass (`npm run lint:fix` fixes most lint/format issues).

- PR title: `[SOLAR-123] Short summary`. Use the PR template. No new dependencies, no edits to
  `.github/workflows/**` or `scripts/**`.
