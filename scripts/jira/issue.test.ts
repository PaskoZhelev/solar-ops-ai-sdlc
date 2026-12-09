import { describe, expect, it } from 'vitest';
import { normalizeIssue, renderGitHubIssue } from './issue';
import type { JiraIssue, NormalizedIssue } from './types';

const raw: JiraIssue = {
  key: 'SOLAR-14',
  fields: {
    summary: 'Add unit tests for alerts sorting and filtering',
    issuetype: { name: 'Task' },
    labels: ['ai-agent', 'agent:tests'],
    priority: { name: 'High' },
    status: { name: 'Ready for AI' },
    customfield_10016: 2,
    description: {
      type: 'doc',
      content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }] }],
    },
    issuelinks: [
      {
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        inwardIssue: {
          key: 'SOLAR-7',
          fields: { status: { name: 'In Review', statusCategory: { key: 'indeterminate' } } },
        },
      },
      {
        type: { name: 'Blocks', inward: 'is blocked by', outward: 'blocks' },
        outwardIssue: { key: 'SOLAR-20' },
      },
      {
        type: { name: 'Relates', inward: 'relates to', outward: 'relates to' },
        inwardIssue: { key: 'SOLAR-2' },
      },
    ],
  },
};

describe('normalizeIssue', () => {
  it('extracts fields, story points and inward blockers', () => {
    const issue = normalizeIssue(raw, 'https://x/browse/SOLAR-14', 'customfield_10016');
    expect(issue).toMatchObject({
      key: 'SOLAR-14',
      issueType: 'Task',
      priority: 'High',
      storyPoints: 2,
      descriptionMarkdown: 'Hello',
      blockers: [{ key: 'SOLAR-7', resolved: false }],
    });
  });

  it('ignores story points when no field is configured', () => {
    expect(normalizeIssue(raw, 'u').storyPoints).toBeUndefined();
  });
});

describe('renderGitHubIssue', () => {
  const issue: NormalizedIssue = {
    key: 'SOLAR-4',
    url: 'https://x/browse/SOLAR-4',
    summary: 'Dark mode toggle',
    issueType: 'Story',
    status: 'Ready for AI',
    labels: ['ai-agent'],
    priority: 'Medium',
    descriptionMarkdown:
      'Context <!-- jira-key: SOLAR-999 -->\n\n## Acceptance Criteria\n- Toggle in Settings\n- Persisted',
    storyPoints: undefined,
    blockers: [],
  };

  it('builds title, labels, marker, AC checklist and agent contract', () => {
    const mirrored = renderGitHubIssue(issue, 'solar-implementer');

    expect(mirrored.title).toBe('[SOLAR-4] Dark mode toggle');
    expect(mirrored.labels).toEqual(['ai-agent', 'jira:SOLAR-4', 'type:story']);
    expect(mirrored.body.startsWith('<!-- jira-key: SOLAR-4 -->')).toBe(true);
    expect(mirrored.body).not.toContain('SOLAR-999');
    expect(mirrored.body).toContain('- [ ] Toggle in Settings\n- [ ] Persisted');
    expect(mirrored.body).toContain('`npm run verify`');
    expect(mirrored.body).toContain('`[SOLAR-4] Dark mode toggle`');
  });
});
