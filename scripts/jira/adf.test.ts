import { describe, expect, it } from 'vitest';
import { adfToMarkdown, textToAdf } from './adf';
import type { AdfNode } from './types';

const text = (t: string, marks?: AdfNode['marks']): AdfNode => ({ type: 'text', text: t, marks });
const p = (...content: AdfNode[]): AdfNode => ({ type: 'paragraph', content });
const li = (...content: AdfNode[]): AdfNode => ({ type: 'listItem', content });
const doc = (...content: AdfNode[]): AdfNode => ({ type: 'doc', content });

describe('adfToMarkdown', () => {
  it('renders headings, paragraphs and inline marks', () => {
    const md = adfToMarkdown(
      doc(
        { type: 'heading', attrs: { level: 2 }, content: [text('Context')] },
        p(
          text('Use '),
          text('strict', [{ type: 'strong' }]),
          text(' mode, see '),
          text('docs', [{ type: 'link', attrs: { href: 'https://example.com' } }]),
          text(' and '),
          text('npm run verify', [{ type: 'code' }]),
        ),
      ),
    );
    expect(md).toBe(
      '## Context\n\nUse **strict** mode, see [docs](https://example.com) and `npm run verify`',
    );
  });

  it('renders bullet, ordered and nested lists', () => {
    const md = adfToMarkdown(
      doc(
        {
          type: 'bulletList',
          content: [
            li(p(text('One')), { type: 'orderedList', content: [li(p(text('Nested')))] }),
            li(p(text('Two'))),
          ],
        },
        { type: 'orderedList', attrs: { order: 3 }, content: [li(p(text('Three')))] },
      ),
    );
    expect(md).toBe('- One\n  1. Nested\n- Two\n\n3. Three');
  });

  it('renders code blocks, rules, quotes and task lists', () => {
    const md = adfToMarkdown(
      doc(
        { type: 'codeBlock', attrs: { language: 'ts' }, content: [text('const a = 1;')] },
        { type: 'rule' },
        { type: 'blockquote', content: [p(text('quoted'))] },
        {
          type: 'taskList',
          content: [
            { type: 'taskItem', attrs: { state: 'DONE' }, content: [text('done')] },
            { type: 'taskItem', attrs: { state: 'TODO' }, content: [text('todo')] },
          ],
        },
      ),
    );
    expect(md).toBe('```ts\nconst a = 1;\n```\n\n---\n\n> quoted\n\n- [x] done\n- [ ] todo');
  });

  it('degrades unknown nodes to their text and handles empty input', () => {
    expect(adfToMarkdown(doc({ type: 'mysteryBlock', content: [p(text('kept'))] }))).toBe('kept');
    expect(adfToMarkdown(null)).toBe('');
  });
});

describe('textToAdf', () => {
  it('produces a valid ADF document root (top-level version, no attrs)', () => {
    const adf = textToAdf('Hello');
    expect(adf).toMatchObject({ version: 1, type: 'doc' });
    expect(adf.attrs).toBeUndefined();
  });

  it('keeps blank lines as empty paragraphs without empty text nodes', () => {
    expect(textToAdf('a\n\nb').content?.[1]).toEqual({ type: 'paragraph', content: [] });
  });

  it('creates one paragraph per line and links URLs', () => {
    const adf = textToAdf('Hello\nRun: https://github.com/run/1');
    expect(adf.content).toHaveLength(2);
    expect(adf.content?.[1]?.content).toEqual([
      { type: 'text', text: 'Run: ' },
      {
        type: 'text',
        text: 'https://github.com/run/1',
        marks: [{ type: 'link', attrs: { href: 'https://github.com/run/1' } }],
      },
    ]);
  });
});
