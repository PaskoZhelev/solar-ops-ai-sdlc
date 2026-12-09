import { LABELS } from './config';
import type { NormalizedIssue } from './types';

/** Definition of Ready validator. Pure: no I/O, fully unit-tested. */

export interface DorOptions {
  allowedTypes: readonly string[];
  requiredLabel: string;
  maxStoryPoints: number;
  oversizeLabel: string;
}

export const DEFAULT_DOR_OPTIONS: DorOptions = {
  allowedTypes: ['Story', 'Bug', 'Task'],
  requiredLabel: LABELS.aiAgent,
  maxStoryPoints: 3,
  oversizeLabel: LABELS.oversize,
};

export interface DorResult {
  ready: boolean;
  problems: string[];
}

const SECTION_NAMES = [
  'acceptance criteria',
  'steps to reproduce',
  'expected',
  'actual',
  'context',
  'out of scope',
  'notes',
  'description',
];

const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function headerRegex(name: string): RegExp {
  // Matches "## Name", "**Name**", "Name:", "**Name:** inline text", "Expected result:" etc.
  return new RegExp(
    `^\\s*(?:#{1,6}\\s*)?(?:\\*\\*|__)?\\s*${escapeRegExp(name)}(?:\\s+(?:result|behaviou?r|results))?\\s*(?:\\*\\*|__)?\\s*:?\\s*(?:\\*\\*|__)?\\s*(.*)$`,
    'i',
  );
}

function isHeaderLine(line: string): boolean {
  if (/^\s*#{1,6}\s+\S/.test(line)) return true;
  return SECTION_NAMES.some(
    (name) => headerRegex(name).test(line) && isStandaloneHeader(line, name),
  );
}

function isStandaloneHeader(line: string, name: string): boolean {
  // Only treat "Name ..." as a header when the name is at the very start (optionally decorated).
  return new RegExp(`^\\s*(?:#{1,6}\\s*)?(?:\\*\\*|__)?\\s*${escapeRegExp(name)}\\b`, 'i').test(
    line,
  );
}

/**
 * Returns the content lines of a named section, or `undefined` when the section is absent.
 * Inline content after the header (e.g. "Expected: 42") counts as the first line.
 */
export function extractSection(markdown: string, name: string): string[] | undefined {
  const lines = markdown.split(/\r?\n/);
  const regex = headerRegex(name);
  const start = lines.findIndex((line) => isStandaloneHeader(line, name) && regex.test(line));
  if (start === -1) return undefined;

  const inline = regex.exec(lines[start] ?? '')?.[1]?.trim() ?? '';
  const content: string[] = inline ? [inline] : [];
  for (const line of lines.slice(start + 1)) {
    if (isHeaderLine(line)) break;
    content.push(line);
  }
  return content.map((l) => l.trim()).filter((l) => l.length > 0);
}

/** Section items with list/checkbox markers stripped. */
export function sectionItems(lines: readonly string[]): string[] {
  return lines
    .map((line) =>
      line
        .replace(/^(?:[-*+]|\d+[.)])\s+/, '')
        .replace(/^\[[ xX]\]\s*/, '')
        .trim(),
    )
    .filter((line) => line.length > 0);
}

export function checkDefinitionOfReady(
  issue: NormalizedIssue,
  options: DorOptions = DEFAULT_DOR_OPTIONS,
): DorResult {
  const problems: string[] = [];
  const labels = issue.labels.map((l) => l.toLowerCase());

  if (!options.allowedTypes.includes(issue.issueType)) {
    problems.push(
      `Issue type "${issue.issueType}" is not eligible (allowed: ${options.allowedTypes.join(', ')}).`,
    );
  }
  if (!labels.includes(options.requiredLabel.toLowerCase())) {
    problems.push(`Missing label \`${options.requiredLabel}\`.`);
  }

  const ac = extractSection(issue.descriptionMarkdown, 'acceptance criteria');
  if (!ac) {
    problems.push('Description has no "Acceptance Criteria" section.');
  } else if (sectionItems(ac).length === 0) {
    problems.push('"Acceptance Criteria" section is empty — add at least one criterion.');
  }

  if (issue.issueType === 'Bug') {
    for (const section of ['Steps to reproduce', 'Expected', 'Actual']) {
      const lines = extractSection(issue.descriptionMarkdown, section.toLowerCase());
      if (!lines || lines.length === 0) {
        problems.push(`Bug is missing a "${section}" section.`);
      }
    }
  }

  if (issue.storyPoints !== undefined && issue.storyPoints > options.maxStoryPoints) {
    problems.push(
      `Story points (${issue.storyPoints}) exceed ${options.maxStoryPoints} — split the ticket.`,
    );
  }
  if (labels.includes(options.oversizeLabel.toLowerCase())) {
    problems.push(`Ticket is labelled \`${options.oversizeLabel}\` — split it before AI work.`);
  }

  const openBlockers = issue.blockers.filter((b) => !b.resolved).map((b) => b.key);
  if (openBlockers.length > 0) {
    problems.push(`Blocked by unresolved issue(s): ${openBlockers.join(', ')}.`);
  }

  return { ready: problems.length === 0, problems };
}
