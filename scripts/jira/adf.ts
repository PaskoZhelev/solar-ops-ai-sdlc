import type { AdfNode } from './types';

/**
 * Converts Atlassian Document Format to Markdown. Supports the subset Jira descriptions
 * commonly use; unknown nodes degrade to their text content.
 */
export function adfToMarkdown(doc: AdfNode | null | undefined): string {
  if (!doc) return '';
  return renderBlocks(doc.content ?? [], 0)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function renderBlocks(nodes: AdfNode[], depth: number): string {
  return nodes.map((node) => renderBlock(node, depth)).join('');
}

function renderBlock(node: AdfNode, depth: number): string {
  switch (node.type) {
    case 'paragraph':
      return `${renderInline(node.content)}\n\n`;
    case 'heading': {
      const level = Math.min(Math.max(Number(node.attrs?.level ?? 2), 1), 6);
      return `${'#'.repeat(level)} ${renderInline(node.content)}\n\n`;
    }
    case 'bulletList':
      return `${renderList(node, depth, () => '-')}\n`;
    case 'orderedList': {
      const start = Number(node.attrs?.order ?? 1);
      return `${renderList(node, depth, (i) => `${start + i}.`)}\n`;
    }
    case 'taskList':
      return `${renderList(node, depth, (_, item) => (item.attrs?.state === 'DONE' ? '- [x]' : '- [ ]'))}\n`;
    case 'codeBlock': {
      const language = typeof node.attrs?.language === 'string' ? node.attrs.language : '';
      return `\`\`\`${language}\n${plainText(node)}\n\`\`\`\n\n`;
    }
    case 'blockquote':
      return `${renderBlocks(node.content ?? [], depth)
        .trim()
        .split('\n')
        .map((line) => `> ${line}`)
        .join('\n')}\n\n`;
    case 'rule':
      return '---\n\n';
    case 'panel':
    case 'expand':
    case 'nestedExpand':
      return renderBlocks(node.content ?? [], depth);
    default:
      return node.content ? renderBlocks(node.content, depth) : renderInline([node]);
  }
}

function renderList(
  list: AdfNode,
  depth: number,
  marker: (index: number, item: AdfNode) => string,
): string {
  const indent = '  '.repeat(depth);
  return (list.content ?? [])
    .map((item, index) => {
      const children = item.content ?? [];
      const inlineChildren = children.filter((c) => !isList(c));
      const nested = children.filter(isList);
      const text =
        item.type === 'taskItem'
          ? renderInline(children)
          : inlineChildren
              .map((c) =>
                c.type === 'paragraph' ? renderInline(c.content) : renderBlock(c, depth),
              )
              .join(' ')
              .trim();
      const nestedText = nested.map((n) => renderBlock(n, depth + 1).trimEnd()).join('\n');
      return `${indent}${marker(index, item)} ${text}${nestedText ? `\n${nestedText}` : ''}\n`;
    })
    .join('');
}

function isList(node: AdfNode): boolean {
  return node.type === 'bulletList' || node.type === 'orderedList' || node.type === 'taskList';
}

function renderInline(nodes: AdfNode[] | undefined): string {
  return (nodes ?? []).map(renderInlineNode).join('');
}

function renderInlineNode(node: AdfNode): string {
  switch (node.type) {
    case 'text':
      return applyMarks(node.text ?? '', node.marks ?? []);
    case 'hardBreak':
      return '\n';
    case 'mention':
      return `@${attr(node, 'text', 'id').replace(/^@/, '') || 'user'}`;
    case 'emoji':
      return attr(node, 'text', 'shortName');
    case 'inlineCard':
    case 'blockCard':
      return typeof node.attrs?.url === 'string' ? `<${node.attrs.url}>` : '';
    default:
      return node.content ? renderInline(node.content) : (node.text ?? '');
  }
}

function attr(node: AdfNode, ...keys: string[]): string {
  for (const key of keys) {
    const value = node.attrs?.[key];
    if (typeof value === 'string' && value) return value;
  }
  return '';
}

function applyMarks(text: string, marks: NonNullable<AdfNode['marks']>): string {
  let out = text;
  for (const mark of marks) {
    switch (mark.type) {
      case 'code':
        out = `\`${out}\``;
        break;
      case 'strong':
        out = `**${out}**`;
        break;
      case 'em':
        out = `_${out}_`;
        break;
      case 'strike':
        out = `~~${out}~~`;
        break;
      case 'link':
        if (typeof mark.attrs?.href === 'string') out = `[${out}](${mark.attrs.href})`;
        break;
    }
  }
  return out;
}

function plainText(node: AdfNode): string {
  if (node.type === 'text') return node.text ?? '';
  return (node.content ?? []).map(plainText).join('');
}

const URL_PATTERN = /(https?:\/\/[^\s)]+)/g;

const WIKI_HEADING = /(^|\s)h[1-6]\.\s/;

/**
 * Converts Jira wiki markup that survived as plain text (e.g. from a CSV import) into Markdown:
 * `h2. Title` → `## Title`, `* item` → `- item`, `# item` → `1. item`. Handles text where the
 * line breaks were lost. Text without wiki headings is returned unchanged.
 */
export function wikiMarkupToMarkdown(text: string): string {
  if (!WIKI_HEADING.test(text)) return text;
  return text
    .replace(/[ \t]+(h[1-6]\.\s)/g, '\n$1')
    .replace(/[ \t]+([*#])[ \t]+/g, '\n$1 ')
    .split('\n')
    .map((line) => {
      const heading = /^\s*(?:#{1,6}\s+)?h([1-6])\.\s+(.*)$/.exec(line);
      if (heading) return `${'#'.repeat(Number(heading[1]))} ${heading[2]}`;
      return line.replace(/^\s*#\s+/, '1. ').replace(/^\s*\*\s+/, '- ');
    })
    .join('\n');
}

/** Builds a simple ADF document from plain text: one paragraph per line, URLs become links. */
export function textToAdf(text: string): AdfNode {
  const paragraphs = text.split(/\r?\n/).map((line): AdfNode => {
    const parts = line.split(URL_PATTERN).filter((part) => part.length > 0);
    return {
      type: 'paragraph',
      content: parts.map((part) =>
        /^https?:\/\//.test(part)
          ? { type: 'text', text: part, marks: [{ type: 'link', attrs: { href: part } }] }
          : { type: 'text', text: part },
      ),
    };
  });
  return { type: 'doc', attrs: { version: 1 }, content: paragraphs };
}
