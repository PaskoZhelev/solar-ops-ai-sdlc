---
applyTo: '**/*.test.ts*'
---

# Test rules

- Vitest APIs are imported explicitly: `import { describe, expect, it, vi } from 'vitest'`.
- Tests run in **Node** (no DOM). Only test pure functions: `src/domain/`, `src/lib/`, feature `selectors.ts` /
  `sorting.ts`. Do not add component/UI tests or testing libraries.
- Build test data inline with small object literals typed with the domain types from `src/domain/types.ts`.
- **No snapshot tests.** Assert on returned values.
- Network: mock `fetch` with `vi.spyOn(globalThis, 'fetch')`; tests must never hit the network.
- Time/timezone-sensitive tests: pass explicit dates or use `vi.useFakeTimers()`; when an AC mentions a
  timezone, run that test with `process.env.TZ` set (e.g. `TZ=<zone> npx vitest run <file>`)
  and document it in the PR.
- One behaviour per `it`; descriptive names in plain English.
- Scripts tests (`scripts/**`) run in the `node` environment with HTTP faked via an injected `fetchImpl`.
