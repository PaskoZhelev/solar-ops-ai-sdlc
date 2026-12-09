import { describe, expect, it } from 'vitest';
import { checkDefinitionOfReady, extractSection, sectionItems } from './dor';
import type { NormalizedIssue } from './types';

function issue(overrides: Partial<NormalizedIssue> = {}): NormalizedIssue {
  return {
    key: 'SOLAR-4',
    url: 'https://example.atlassian.net/browse/SOLAR-4',
    summary: 'Dark mode toggle',
    issueType: 'Story',
    status: 'Ready for AI',
    labels: ['ai-agent'],
    priority: 'Medium',
    descriptionMarkdown:
      '## Acceptance Criteria\n\n- Given settings, when toggled, then theme changes',
    storyPoints: undefined,
    blockers: [],
    ...overrides,
  };
}

const bugDescription = [
  '## Steps to reproduce',
  '1. Open dashboard',
  '## Expected',
  'Total equals sum of sites',
  '## Actual',
  'Total is lower',
  '## Acceptance Criteria',
  '- KPI equals the sum of all sites',
].join('\n');

describe('extractSection', () => {
  it('reads content until the next heading', () => {
    expect(
      extractSection(
        '## Context\nfoo\n## Acceptance Criteria\n- a\n- b\n## Notes\nx',
        'acceptance criteria',
      ),
    ).toEqual(['- a', '- b']);
  });

  it('supports bold and colon headers with inline content', () => {
    expect(extractSection('**Expected:** 42 kW\n**Actual:** 40 kW', 'expected')).toEqual(['42 kW']);
    expect(extractSection('Acceptance criteria:\n* one', 'acceptance criteria')).toEqual(['* one']);
  });

  it('returns undefined when absent and ignores words that merely start with the name', () => {
    expect(extractSection('Expectedly fine', 'expected')).toBeUndefined();
  });
});

describe('sectionItems', () => {
  it('strips list and checkbox markers', () => {
    expect(sectionItems(['- [ ] one', '2) two', '* three', '-'])).toEqual([
      'one',
      'two',
      'three',
      '-',
    ]);
  });
});

describe('checkDefinitionOfReady', () => {
  it('accepts a well-formed story', () => {
    expect(checkDefinitionOfReady(issue())).toEqual({ ready: true, problems: [] });
  });

  it('accepts a well-formed bug', () => {
    expect(
      checkDefinitionOfReady(issue({ issueType: 'Bug', descriptionMarkdown: bugDescription }))
        .ready,
    ).toBe(true);
  });

  it('rejects missing label, wrong type and missing acceptance criteria', () => {
    const result = checkDefinitionOfReady(
      issue({ issueType: 'Epic', labels: [], descriptionMarkdown: 'Make dashboard better' }),
    );
    expect(result.ready).toBe(false);
    expect(result.problems).toEqual([
      expect.stringContaining('Issue type "Epic"'),
      expect.stringContaining('Missing label `ai-agent`'),
      expect.stringContaining('no "Acceptance Criteria" section'),
    ]);
  });

  it('rejects an empty acceptance criteria section', () => {
    const result = checkDefinitionOfReady(
      issue({ descriptionMarkdown: '## Acceptance Criteria\n\n## Notes\nx' }),
    );
    expect(result.problems).toEqual([expect.stringContaining('section is empty')]);
  });

  it('requires reproduction details for bugs', () => {
    const result = checkDefinitionOfReady(issue({ issueType: 'Bug' }));
    expect(result.problems).toEqual([
      expect.stringContaining('"Steps to reproduce"'),
      expect.stringContaining('"Expected"'),
      expect.stringContaining('"Actual"'),
    ]);
  });

  it('rejects oversized tickets by points or label', () => {
    expect(checkDefinitionOfReady(issue({ storyPoints: 5 })).problems).toEqual([
      expect.stringContaining('Story points (5) exceed 3'),
    ]);
    expect(checkDefinitionOfReady(issue({ storyPoints: 3 })).ready).toBe(true);
    expect(checkDefinitionOfReady(issue({ labels: ['ai-agent', 'size:L'] })).problems).toEqual([
      expect.stringContaining('`size:L`'),
    ]);
  });

  it('rejects tickets with unresolved blockers only', () => {
    const result = checkDefinitionOfReady(
      issue({
        blockers: [
          { key: 'SOLAR-7', resolved: false },
          { key: 'SOLAR-1', resolved: true },
        ],
      }),
    );
    expect(result.problems).toEqual(['Blocked by unresolved issue(s): SOLAR-7.']);
  });
});
