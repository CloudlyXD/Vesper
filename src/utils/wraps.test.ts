import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_WRAPS,
  appendMessageToThread,
  createThread,
  deriveThreadTitle,
  extractTemplateVariables,
  filterThreads,
  formatLatency,
  interpolateTemplate,
  sortThreadsPinnedFirst,
  validateWrapInput,
} from './wraps';

test('deriveThreadTitle truncates long strings cleanly', () => {
  assert.equal(deriveThreadTitle('   '), 'New Conversation');
  assert.equal(deriveThreadTitle('Short prompt'), 'Short prompt');
  const long = 'Design a scalable React Native architecture with offline sync and encrypted storage';
  const derived = deriveThreadTitle(long);
  assert.ok(derived.length <= 42);
  assert.ok(derived.endsWith('...'));
});

test('appendMessageToThread updates title on first user message', () => {
  const wrap = DEFAULT_WRAPS[0];
  const thread = createThread(wrap, 'balanced', 1000);
  const updated = appendMessageToThread(thread, {
    id: 'm1',
    role: 'user',
    text: 'Explain iOS spring damping curves',
    createdAt: 2000,
  });
  assert.equal(updated.title, 'Explain iOS spring damping curves');
  assert.equal(updated.messages.length, 1);
  assert.equal(updated.updatedAt, 2000);
});

test('sortThreadsPinnedFirst places pinned threads above newer unpinned threads', () => {
  const wrap = DEFAULT_WRAPS[0];
  const unpinnedNew = { ...createThread(wrap, 'instant', 5000), id: 'a', updatedAt: 5000, pinned: false };
  const pinnedOld = { ...createThread(wrap, 'instant', 1000), id: 'b', updatedAt: 1000, pinned: true };
  const sorted = sortThreadsPinnedFirst([unpinnedNew, pinnedOld]);
  assert.deepEqual(
    sorted.map((t) => t.id),
    ['b', 'a'],
  );
});

test('filterThreads searches both thread titles and message bodies', () => {
  const wrap = DEFAULT_WRAPS[0];
  const t1 = appendMessageToThread(
    { ...createThread(wrap, 'instant', 100), id: 't1', title: 'Alpha' },
    { id: 'm1', role: 'user', text: 'SwiftUI navigation stack', createdAt: 101 },
  );
  const t2 = appendMessageToThread(
    { ...createThread(wrap, 'instant', 200), id: 't2', title: 'Beta' },
    { id: 'm2', role: 'user', text: 'Postgres indexing', createdAt: 201 },
  );
  assert.equal(filterThreads([t1, t2], 'swiftui').length, 1);
  assert.equal(filterThreads([t1, t2], 'beta').length, 1);
  assert.equal(filterThreads([t1, t2], '').length, 2);
});

test('extractTemplateVariables and interpolateTemplate handle variables in order', () => {
  const tpl = 'Audit {{product}} for {{audience}} using {{product}} guidelines.';
  assert.deepEqual(extractTemplateVariables(tpl), ['product', 'audience']);
  const filled = interpolateTemplate(tpl, { product: 'Vesper', audience: 'Founders' });
  assert.equal(filled, 'Audit Vesper for Founders using Vesper guidelines.');
  const partial = interpolateTemplate(tpl, { product: 'Vesper' });
  assert.equal(partial, 'Audit Vesper for [audience] using Vesper guidelines.');
});

test('validateWrapInput rejects empty names or short instructions', () => {
  assert.ok(
    validateWrapInput({
      name: 'A',
      subtitle: 'Sub',
      systemInstruction: 'Valid system instruction text',
      category: 'Custom',
      defaultMode: 'balanced',
    }),
  );
  assert.ok(
    validateWrapInput({
      name: 'Critic',
      subtitle: 'Sub',
      systemInstruction: 'Too short',
      category: 'Custom',
      defaultMode: 'balanced',
    }),
  );
  assert.equal(
    validateWrapInput({
      name: 'Product Critic',
      subtitle: 'Sharp UX reviews',
      systemInstruction: 'Critique product specs for clarity, edge cases, and usability.',
      category: 'Custom',
      defaultMode: 'balanced',
    }),
    null,
  );
});

test('formatLatency formats ms and seconds clearly', () => {
  assert.equal(formatLatency(420), '420 ms');
  assert.equal(formatLatency(1450), '1.5 s');
  assert.equal(formatLatency(undefined), '');
});
