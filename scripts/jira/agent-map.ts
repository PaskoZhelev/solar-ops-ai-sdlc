/** Maps Jira tickets to the custom agent profiles in `.github/agents/`. */

export const AGENTS = {
  implementer: 'solar-implementer',
  bugfixer: 'solar-bugfixer',
  testWriter: 'solar-test-writer',
} as const;

export type AgentName = (typeof AGENTS)[keyof typeof AGENTS];

const LABEL_TO_AGENT: Record<string, AgentName> = {
  'agent:bugfix': AGENTS.bugfixer,
  'agent:tests': AGENTS.testWriter,
  'agent:implement': AGENTS.implementer,
};

/** Explicit `agent:*` label wins; otherwise Bugs → bugfixer, everything else → implementer. */
export function selectAgent(issue: { issueType: string; labels: readonly string[] }): AgentName {
  for (const label of issue.labels) {
    const agent = LABEL_TO_AGENT[label.toLowerCase()];
    if (agent) return agent;
  }
  return issue.issueType === 'Bug' ? AGENTS.bugfixer : AGENTS.implementer;
}
