---
applyTo: 'src/**/*.tsx'
---

# React component rules

- Function components with **named exports**; props typed with an `interface XxxProps`.
- Keep components presentational. Compute derived data in pure functions (`selectors.ts`, `domain/calculations.ts`)
  (add a small unit test only if the ticket asks for one).
- Load data through `useRepository()` + `useAsync(load)`; wrap the loader in `useCallback` so it is stable.
  Handle the `loading` and `error` states with `LoadingMessage` / `ErrorMessage` from `components/AsyncStatus`.
- Routing: use `Link`/`NavLink`/`useNavigate` from `react-router`. Paths are hash-based (`HashRouter`); never
  build URLs with `window.location`.
- Styles: a sibling `Component.module.css`, using CSS variables from `src/styles/tokens.css` (needed for theming).
- Accessibility: semantic elements (`<table>` with `<caption>`, `<nav aria-label>`, `<button type="button">`),
  every interactive element reachable by keyboard, visible text or `aria-label` on controls.
- Reuse existing components (`DataTable`, `KpiCard`, `StatusBadge`, `ComingSoon`) before creating new ones.
- No `useEffect` for derived state; derive during render or with `useMemo`.
