import { describe, expect, it } from 'vitest';
import { selectAgent } from './agent-map';

describe('selectAgent', () => {
  it.each([
    [{ issueType: 'Story', labels: ['ai-agent'] }, 'solar-implementer'],
    [{ issueType: 'Task', labels: [] }, 'solar-implementer'],
    [{ issueType: 'Bug', labels: ['ai-agent'] }, 'solar-bugfixer'],
    [{ issueType: 'Story', labels: ['agent:bugfix'] }, 'solar-bugfixer'],
    [{ issueType: 'Task', labels: ['Agent:Tests'] }, 'solar-test-writer'],
    [{ issueType: 'Bug', labels: ['agent:implement'] }, 'solar-implementer'],
  ])('maps %o to %s', (issue, agent) => {
    expect(selectAgent(issue)).toBe(agent);
  });
});
