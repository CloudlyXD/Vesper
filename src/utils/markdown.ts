export type InlineToken =
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'bold_italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; url: string };

export type MarkdownBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'blockquote'; text: string }
  | { type: 'code'; language: string; code: string }
  | { type: 'hr' };

const HR_LINE_RE = /^(?:\*\s*){3,}$|^(?:-\s*){3,}$|^(?:_\s*){3,}$/;

function findClosingDoubleMarker(input: string, start: number, ch: '*' | '_'): number {
  let j = start;
  while (j < input.length - 1) {
    if (input[j] === '`') {
      const closeTick = input.indexOf('`', j + 1);
      if (closeTick !== -1) {
        j = closeTick + 1;
        continue;
      }
    }
    if (input[j] === ch && input[j + 1] === ch) {
      // Allow closing `**` at `***` (e.g. `**bold *italic***`), or standalone `**`
      if (j > start && !/\s/.test(input[j - 1])) {
        if (input[j + 2] === ch) {
          // If this is `***`, take the last two chars so inner single `*` closes cleanly
          return j + 1;
        }
        return j;
      }
    }
    j++;
  }
  return -1;
}

function findClosingSingleMarker(input: string, start: number, ch: '*' | '_'): number {
  let j = start;
  while (j < input.length) {
    if (input[j] === '`') {
      const closeTick = input.indexOf('`', j + 1);
      if (closeTick !== -1) {
        j = closeTick + 1;
        continue;
      }
    }
    // Skip inner **...** spans so `*italic **bold** text*` matches the outer `*`
    if (input[j] === ch && input[j + 1] === ch) {
      const closeDouble = findClosingDoubleMarker(input, j + 2, ch);
      if (closeDouble !== -1) {
        j = closeDouble + 2;
        continue;
      }
    }
    if (input[j] === ch && input[j + 1] !== ch) {
      if (j > start && !/\s/.test(input[j - 1])) {
        if (ch === '_' && j + 1 < input.length && /[a-zA-Z0-9]/.test(input[j + 1])) {
          j++;
          continue;
        }
        return j;
      }
    }
    j++;
  }
  return -1;
}

export function parseInlineTokens(input: string): InlineToken[] {
  const tokens: InlineToken[] = [];
  let textBuf = '';
  let i = 0;

  const flushText = () => {
    if (textBuf) {
      tokens.push({ type: 'text', value: textBuf });
      textBuf = '';
    }
  };

  while (i < input.length) {
    const ch = input[i];

    // Inline code `...`
    if (ch === '`') {
      const close = input.indexOf('`', i + 1);
      if (close > i + 1) {
        flushText();
        tokens.push({ type: 'code', value: input.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    }

    // Markdown link [label](https://...)
    if (ch === '[') {
      const linkMatch = /^\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/.exec(input.slice(i));
      if (linkMatch) {
        flushText();
        tokens.push({ type: 'link', label: linkMatch[1], url: linkMatch[2] });
        i += linkMatch[0].length;
        continue;
      }
    }

    // Triple ***...*** or ___...___ (bold + italic)
    if ((ch === '*' || ch === '_') && input.slice(i, i + 3) === ch.repeat(3)) {
      const marker = ch.repeat(3);
      const close = input.indexOf(marker, i + 3);
      if (close > i + 3 && !/\s/.test(input[i + 3]) && !/\s/.test(input[close - 1])) {
        flushText();
        tokens.push({ type: 'bold_italic', value: input.slice(i + 3, close) });
        i = close + 3;
        continue;
      }
    }

    // Double **...** or __...__ (bold, supports nested italic inside)
    if ((ch === '*' || ch === '_') && input[i + 1] === ch && i + 2 < input.length && !/\s/.test(input[i + 2])) {
      const close = findClosingDoubleMarker(input, i + 2, ch);
      if (close > i + 2) {
        flushText();
        tokens.push({ type: 'bold', value: input.slice(i + 2, close) });
        i = close + 2;
        continue;
      }
    }

    // Single *...* or _..._ (italic, supports nested bold inside)
    if (
      (ch === '*' || ch === '_') &&
      input[i + 1] !== ch &&
      i + 1 < input.length &&
      !/\s/.test(input[i + 1]) &&
      !(ch === '_' && i > 0 && /[a-zA-Z0-9]/.test(input[i - 1]))
    ) {
      const close = findClosingSingleMarker(input, i + 1, ch);
      if (close > i + 1) {
        flushText();
        tokens.push({ type: 'italic', value: input.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    }

    textBuf += ch;
    i++;
  }

  flushText();
  return tokens;
}

export function parseMarkdownBlocks(markdown: string): MarkdownBlock[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      if (i < lines.length && lines[i].trim().startsWith('```')) {
        i++;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
      });
      continue;
    }

    // Horizontal rule / thematic break (***, ---, ___)
    if (HR_LINE_RE.test(trimmed)) {
      blocks.push({ type: 'hr' });
      i++;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        level: headingMatch[1].length as 1 | 2 | 3,
        text: headingMatch[2].trim(),
      });
      i++;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('> ')) {
        quoteLines.push(lines[i].trim().slice(2));
        i++;
      }
      blocks.push({ type: 'blockquote', text: quoteLines.join(' ') });
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: false, items });
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i++;
      }
      blocks.push({ type: 'list', ordered: true, items });
      continue;
    }

    // Paragraph (coalesce contiguous plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !lines[i].trim().startsWith('```') &&
      !HR_LINE_RE.test(lines[i].trim()) &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return blocks;
}
