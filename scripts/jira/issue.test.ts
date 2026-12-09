import { describe, expect, it } from 'vitest';
import { checkDefinitionOfReady } from './dor';
import { normalizeIssue, renderGitHubIssue } from './issue';
import type { AdfNode, JiraIssue, NormalizedIssue } from './types';

describe('normalizeIssue with wiki markup left over from CSV import', () => {
  const wiki = [
    'h2. Context',
    'Dashboard KPI.',
    'h2. Steps to reproduce',
    '# Reset demo data',
    '# Open the Dashboard',
    'h2. Expected',
    'Full total.',
    'h2. Actual',
    'Lower total.',
    'h2. Acceptance Criteria',
    '* Total equals the sum of all sites',
    '* A unit test is added',
  ];
  const text = (t: string): AdfNode => ({ type: 'text', text: t });
  const bug = (description: AdfNode): JiraIssue => ({
    key: 'SOLAR-19',
    fields: {
      summary: 'Total capacity bug',
      issuetype: { name: 'Bug' },
      labels: ['ai-agent'],
      status: { name: 'Ready for AI' },
      description,
    },
  });
  const ready = (description: AdfNode) =>
    checkDefinitionOfReady(normalizeIssue(bug(description), 'u'));

  it('accepts wiki markup as separate paragraphs', () => {
    const doc: AdfNode = {
      type: 'doc',
      content: wiki.map((line) => ({ type: 'paragraph', content: [text(line)] })),
    };
    expect(ready(doc)).toEqual({ ready: true, problems: [] });
  });

  it('accepts wiki markup collapsed into a single heading', () => {
    const [, ...rest] = wiki;
    const doc: AdfNode = {
      type: 'doc',
      content: [
        { type: 'heading', attrs: { level: 2 }, content: [text(['Context', ...rest].join(' '))] },
      ],
    };
    expect(ready(doc)).toEqual({ ready: true, problems: [] });
  });

  it('accepts wiki markup in one paragraph with hard breaks', () => {
    const content = wiki.flatMap((line, i) =>
      i === 0 ? [text(line)] : [{ type: 'hardBreak' }, text(line)],
    );
    expect(ready({ type: 'doc', content: [{ type: 'paragraph', content }] })).toEqual({
      ready: true,
      problems: [],
    });
  });

  it('renders wiki headings and lists as Markdown for the agent', () => {
    const doc: AdfNode = {
      type: 'doc',
      content: [{ type: 'paragraph', content: [text(wiki.join(' '))] }],
    };
    const md = normalizeIssue(bug(doc), 'u').descriptionMarkdown;
    expect(md).toContain(
      '## Acceptance Criteria\n- Total equals the sum of all sites\n- A unit test is added',
    );
    expect(md).toContain('## Steps to reproduce\n1. Reset demo data\n1. Open the Dashboard');
  });
});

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
