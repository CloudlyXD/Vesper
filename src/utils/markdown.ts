export type InlineToken =
  | { type: 'math'; value: string; display: boolean }
  | { type: 'text'; value: string }
  | { type: 'bold'; value: string }
  | { type: 'italic'; value: string }
  | { type: 'bold_italic'; value: string }
  | { type: 'code'; value: string }
  | { type: 'link'; label: string; url: string };

export type MarkdownBlock =
  | { type: 'math'; text: string }
  | { type: 'table'; headers: string[]; rows: string[][]; align: ('left' | 'right' | 'center')[] }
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

// Keep currency and incomplete streaming delimiters as text.
function readMath(input: string, start: number) {
  const opening = input.slice(start, start + 2);
  const closing = opening === '\\(' ? '\\)' : opening === '\\[' ? '\\]' :
    opening === '$$' ? '$$' : input[start] === '$' ? '$' : '';
  if (!closing) return;
  const from = start + closing.length;
  if (closing === '$' && /\s/.test(input[from] ?? '')) return;
  for (let pos = from; pos < input.length && pos - from <= 8192; pos++) {
    if (input.charCodeAt(pos) === 96) return;
    if (input.startsWith(closing, pos)) {
      const value = input.slice(from, pos);
      if (!value.trim()) return;
      if (closing === '$' && (/\s$/.test(value) || /\d/.test(input[pos+1] ?? '') ||
          /^\d[\d,.]*\s+[a-zA-Z]/.test(value))) return;
      return {value: value.trim(), display: closing === '$$' || closing === '\\]', end: pos + closing.length};
    }
    if (input[pos] === '\\') pos++;
  }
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

    if (ch === '\\' && input[i+1] === '$') {
      textBuf += '$';
      i += 2;
      continue;
    }
    if (ch === '$' || ch === '\\') {
      const math = readMath(input, i);
      if (math) {
        flushText();
        tokens.push({type:'math', value:math.value, display:math.display});
        i = math.end;
        continue;
      }
    }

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

function tableCells(line: string) {
  return line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/)
    .map(cell => cell.trim().replace(/\\\|/g, '|'));
}

function startsTable(lines: string[], i: number) {
  if (!lines[i]?.includes('|') || !lines[i+1]?.includes('|') || !/^[:|\s-]+$/.test(lines[i+1])) return false;
  const separators = tableCells(lines[i+1]);
  return separators.length === tableCells(lines[i]).length && separators.every(s => /^:?-+:?$/.test(s));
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

    if (trimmed === '$$' || trimmed === '\\[') {
      const close = trimmed === '$$' ? '$$' : '\\]';
      let end = i + 1;
      while (end < lines.length && lines[end].trim() !== close && lines[end].trim() !== '') end++;
      if (lines[end]?.trim() === close && end > i + 1) {
        blocks.push({ type: 'math', text: lines.slice(i+1, end).join('\n') });
        i = end + 1;
        continue;
      }
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const info = trimmed.slice(3).trim();
      const inline = info.match(/^(visual|json|visualization|genui)?\s*(\{.*)$/i);
      const language = inline ? inline[1] || 'text' : info || 'text';
      const codeLines: string[] = [];
      if (inline) codeLines.push(inline[2].replace(/```$/, ''));
      i++;
      let closed = !!inline && info.endsWith('```');
      while (!closed && i < lines.length && !lines[i].trim().startsWith('```')) {
        if (/^(visual|json|visualization|genui)$/i.test(language) && /}\s*```\s*$/.test(lines[i])) {
          codeLines.push(lines[i++].replace(/```\s*$/, ''));
          closed = true;
          break;
        }
        codeLines.push(lines[i]);
        i++;
      }
      if (!closed && i < lines.length && /^```+$/.test(lines[i].trim())) {
        i++;
      }
      blocks.push({
        type: 'code',
        language,
        code: codeLines.join('\n'),
      });
      continue;
    }

    if (startsTable(lines,i)) {
      const headers = tableCells(lines[i]);
      const align = tableCells(lines[i+1]).map(s =>
        s.endsWith(':') ? (s.startsWith(':') ? 'center' : 'right') : 'left');
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].includes('|') && !lines[i].trim().startsWith('```')) {
        const cells = tableCells(lines[i]);
        if (cells.length !== headers.length) break;
        rows.push(cells);
        i++;
      }
      blocks.push({ type: 'table', headers, align, rows });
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
      !startsTable(lines,i) &&
      !(paraLines.length && ['$$', '\\['].includes(lines[i].trim())) &&
      !lines[i].trim().startsWith('```') &&
      !HR_LINE_RE.test(lines[i].trim()) &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith('> ') &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      // Isolate an unfenced visual from adjacent prose, even without blank lines.
      if (paraLines.length && !paraLines[0].startsWith('{') && /^\{\s*"(type|title)"\s*:/.test(lines[i].trim())) break;
      paraLines.push(lines[i].trim());
      i++;
      if (paraLines[0].startsWith('{') && paraLines[paraLines.length-1].endsWith('}') &&
          (i === lines.length || !/^[}\],]/.test(lines[i].trim()))) break;
    }
    if (paraLines.length > 0) {
      blocks.push({ type: 'paragraph', text: paraLines.join(' ') });
    }
  }

  return blocks;
}
