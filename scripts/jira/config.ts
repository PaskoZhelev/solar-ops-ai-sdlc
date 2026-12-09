/** Shared constants for the Jira ⇄ GitHub automation. Status names must match the Jira workflow. */

export const STATUS = {
  readyForAi: 'Ready for AI',
  aiInProgress: 'AI In Progress',
  inReview: 'In Review',
  done: 'Done',
  needsRefinement: 'Needs Refinement',
  blocked: 'Blocked',
} as const;

export const LABELS = {
  aiAgent: 'ai-agent',
  oversize: 'size:L',
  jiraPrefix: 'jira:',
} as const;

export const DEFAULT_PROJECT_KEY = 'SOLAR';

export function keyPattern(projectKey: string): RegExp {
  return new RegExp(`^${projectKey}-\\d+$`);
}

/** Global matcher for keys anywhere in free text (commit messages, PR bodies). */
export function keyMatcher(projectKey: string): RegExp {
  return new RegExp(`\\b${projectKey}-\\d+\\b`, 'g');
}

export function jiraLabel(key: string): string {
  return `${LABELS.jiraPrefix}${key}`;
}

export function hiddenKeyMarker(key: string): string {
  return `<!-- jira-key: ${key} -->`;
}
