import test from 'node:test';
import assert from 'node:assert/strict';
import { parseInlineTokens, parseMarkdownBlocks } from './markdown';

test('parseMarkdownBlocks handles headings, lists, and fenced code blocks', () => {
  const md = [
    '### Architecture',
    '',
    'First paragraph line.',
    '',
    '- Item one',
    '- Item two',
    '',
    '```ts',
    'const x = 1;',
    '```',
  ].join('\n');

  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 4);
  assert.deepEqual(blocks[0], { type: 'heading', level: 3, text: 'Architecture' });
  assert.deepEqual(blocks[1], { type: 'paragraph', text: 'First paragraph line.' });
  assert.deepEqual(blocks[2], { type: 'list', ordered: false, items: ['Item one', 'Item two'] });
  assert.deepEqual(blocks[3], { type: 'code', language: 'ts', code: 'const x = 1;' });
});

test('parseMarkdownBlocks handles unclosed streaming code fences gracefully', () => {
  const md = '```json\n{"ok": true}';
  const blocks = parseMarkdownBlocks(md);
  assert.equal(blocks.length, 1);
  assert.deepEqual(blocks[0], { type: 'code', language: 'json', code: '{"ok": true}' });
});

test('parseInlineTokens extracts bold, italic, and inline code', () => {
  const tokens = parseInlineTokens('Use **bold**, *italic*, and `code` cleanly.');
  assert.deepEqual(tokens, [
    { type: 'text', value: 'Use ' },
    { type: 'bold', value: 'bold' },
    { type: 'text', value: ', ' },
    { type: 'italic', value: 'italic' },
    { type: 'text', value: ', and ' },
    { type: 'code', value: 'code' },
    { type: 'text', value: ' cleanly.' },
  ]);
});

test('parseInlineTokens handles nested bold+italic, triple asterisks, and links', () => {
  assert.deepEqual(parseInlineTokens('***Both*** and **Bold *italic* text** and *Italic **bold** text*'), [
    { type: 'bold_italic', value: 'Both' },
    { type: 'text', value: ' and ' },
    { type: 'bold', value: 'Bold *italic* text' },
    { type: 'text', value: ' and ' },
    { type: 'italic', value: 'Italic **bold** text' },
  ]);

  assert.deepEqual(parseInlineTokens('See [Vesper](https://vesper.ai) now.'), [
    { type: 'text', value: 'See ' },
    { type: 'link', label: 'Vesper', url: 'https://vesper.ai' },
    { type: 'text', value: ' now.' },
  ]);
});
