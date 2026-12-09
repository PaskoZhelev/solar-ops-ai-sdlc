/** Pure PR guardrail rules used by .github/workflows/pr-guardrails.yml. */

export interface GuardrailInput {
  title: string;
  draft: boolean;
  author: string;
  labels: readonly string[];
  changedLines: number;
  files: readonly string[];
  basePackageJson?: string;
  headPackageJson?: string;
}

export interface GuardrailOptions {
  projectKey: string;
  maxChangedLines: number;
  sensitivePaths: readonly string[];
  exemptAuthors: readonly string[];
}

export const DEFAULT_GUARDRAIL_OPTIONS: GuardrailOptions = {
  projectKey: 'SOLAR',
  maxChangedLines: 400,
  sensitivePaths: [
    '.github/workflows/',
    '.github/agents/',
    '.github/copilot-instructions.md',
    '.github/CODEOWNERS',
    'scripts/jira/',
    'scripts/lib/',
    'scripts/guardrails/',
    'eslint.config.js',
    'vite.config.ts',
  ],
  exemptAuthors: ['dependabot[bot]'],
};

export const LABEL_CAREFUL_REVIEW = 'needs-careful-review';
export const LABEL_DEPS_APPROVED = 'deps-approved';

export interface GuardrailResult {
  failures: string[];
  warnings: string[];
  sensitiveFiles: string[];
  addedDependencies: string[];
}

const DEPENDENCY_FIELDS = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
] as const;

function dependencyNames(packageJson: string | undefined): Set<string> {
  if (!packageJson) return new Set();
  const parsed = JSON.parse(packageJson) as Partial<
    Record<(typeof DEPENDENCY_FIELDS)[number], Record<string, string>>
  >;
  return new Set(DEPENDENCY_FIELDS.flatMap((field) => Object.keys(parsed[field] ?? {})));
}

export function addedDependencies(basePackageJson?: string, headPackageJson?: string): string[] {
  const base = dependencyNames(basePackageJson);
  return [...dependencyNames(headPackageJson)].filter((name) => !base.has(name)).sort();
}

export function evaluateGuardrails(
  input: GuardrailInput,
  options: GuardrailOptions = DEFAULT_GUARDRAIL_OPTIONS,
): GuardrailResult {
  const failures: string[] = [];
  const warnings: string[] = [];
  const exempt = options.exemptAuthors.includes(input.author);

  const titlePattern = new RegExp(`^\\[${options.projectKey}-\\d+\\] .+`);
  if (!exempt && !titlePattern.test(input.title)) {
    const message = `PR title must match \`[${options.projectKey}-123] Short summary\` (got: "${input.title}").`;
    if (input.draft) warnings.push(`${message} Fix it before marking the PR ready for review.`);
    else failures.push(message);
  }

  if (input.changedLines > options.maxChangedLines) {
    warnings.push(
      `Large diff: ${input.changedLines} changed lines (guideline ≤ ${options.maxChangedLines}). Consider splitting the ticket.`,
    );
  }

  const sensitiveFiles = input.files.filter((file) =>
    options.sensitivePaths.some((path) =>
      path.endsWith('/') ? file.startsWith(path) : file === path,
    ),
  );
  if (sensitiveFiles.length > 0) {
    warnings.push(
      `Touches sensitive paths — requires careful human review:\n${sensitiveFiles.map((f) => `  - \`${f}\``).join('\n')}`,
    );
  }

  const added = addedDependencies(input.basePackageJson, input.headPackageJson);
  if (added.length > 0 && !input.labels.includes(LABEL_DEPS_APPROVED)) {
    failures.push(
      `New dependencies require the \`${LABEL_DEPS_APPROVED}\` label: ${added.map((d) => `\`${d}\``).join(', ')}.`,
    );
  }

  return { failures, warnings, sensitiveFiles, addedDependencies: added };
}

export function renderGuardrailReport(result: GuardrailResult): string {
  if (result.failures.length === 0 && result.warnings.length === 0) {
    return '### ✅ PR guardrails passed';
  }
  return [
    `### ${result.failures.length > 0 ? '❌' : '⚠️'} PR guardrails`,
    '',
    ...result.failures.map((f) => `- ❌ ${f}`),
    ...result.warnings.map((w) => `- ⚠️ ${w}`),
  ].join('\n');
}
