import { describe, expect, it } from 'vitest';
import {
  addedDependencies,
  evaluateGuardrails,
  renderGuardrailReport,
  type GuardrailInput,
} from './checks';

const input = (overrides: Partial<GuardrailInput> = {}): GuardrailInput => ({
  title: '[SOLAR-4] Dark mode toggle',
  draft: false,
  author: 'Copilot',
  labels: [],
  changedLines: 120,
  files: ['src/features/settings/SettingsPage.tsx'],
  ...overrides,
});

const pkg = (deps: Record<string, string>, devDeps: Record<string, string> = {}) =>
  JSON.stringify({ dependencies: deps, devDependencies: devDeps });

describe('evaluateGuardrails', () => {
  it('passes a well-formed PR', () => {
    const result = evaluateGuardrails(input());
    expect(result.failures).toEqual([]);
    expect(result.warnings).toEqual([]);
    expect(renderGuardrailReport(result)).toBe('### ✅ PR guardrails passed');
  });

  it('fails a bad title, but only warns while draft', () => {
    expect(evaluateGuardrails(input({ title: 'Fix stuff' })).failures).toHaveLength(1);
    const draft = evaluateGuardrails(input({ title: '[WIP] Fix stuff', draft: true }));
    expect(draft.failures).toEqual([]);
    expect(draft.warnings[0]).toContain('[SOLAR-123]');
  });

  it('exempts dependabot from the title rule', () => {
    expect(
      evaluateGuardrails(input({ title: 'Bump vite', author: 'dependabot[bot]' })).failures,
    ).toEqual([]);
  });

  it('warns on large diffs and sensitive paths', () => {
    const result = evaluateGuardrails(
      input({
        changedLines: 401,
        files: ['.github/workflows/ci.yml', 'scripts/jira/intake.ts', 'vite.config.ts', 'src/x.ts'],
      }),
    );
    expect(result.warnings).toHaveLength(2);
    expect(result.sensitiveFiles).toEqual([
      '.github/workflows/ci.yml',
      'scripts/jira/intake.ts',
      'vite.config.ts',
    ]);
    expect(renderGuardrailReport(result)).toContain('⚠️');
  });

  it('fails on new dependencies unless deps-approved is present', () => {
    const base = pkg({ react: '1' });
    const head = pkg({ react: '2', lodash: '4' }, { chalk: '5' });
    const blocked = evaluateGuardrails(input({ basePackageJson: base, headPackageJson: head }));
    expect(blocked.failures).toEqual([
      'New dependencies require the `deps-approved` label: `chalk`, `lodash`.',
    ]);
    expect(renderGuardrailReport(blocked)).toContain('❌');

    const approved = evaluateGuardrails(
      input({ basePackageJson: base, headPackageJson: head, labels: ['deps-approved'] }),
    );
    expect(approved.failures).toEqual([]);
  });
});

describe('addedDependencies', () => {
  it('ignores version bumps and removals', () => {
    expect(addedDependencies(pkg({ a: '1', b: '1' }), pkg({ a: '2' }))).toEqual([]);
    expect(addedDependencies(undefined, undefined)).toEqual([]);
  });
});
