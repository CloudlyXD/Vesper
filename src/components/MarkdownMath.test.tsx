import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownRenderer } from './MarkdownRenderer';

const render = (content: string) => renderToStaticMarkup(<MarkdownRenderer content={content}/>);

test('renders the two drug notation examples and chemistry markup', () => {
  const html = render('Endothelial $PGI_2$ and platelet **$TXA_2$**. Water is $\\ce{H2O}$.');
  assert.equal(html.match(/class="katex"/g)?.length, 1);
  assert.match(html, /PGI<sub[^>]*>2<\/sub>/);
  assert.match(html, /<strong[^>]*>.*TXA<sub[^>]*>2<\/sub>/);
  assert.doesNotMatch(html, /overflow-x-auto/);
  assert.doesNotMatch(html, /\$PGI|\$TXA/);
});

test('renders bracket, parenthesis and dollar equations with accessible MathML', () => {
  const html = render('Inline \\(x^2\\)\n$$\n\\frac{1}{2}\n$$\n\\[a+b\\]');
  assert.equal(html.match(/class="katex-display"/g)?.length,2);
  assert.match(html, /<mfrac>/);
  assert.match(html, /<msup>/);
});

test('keeps currency, code and incomplete expressions literal', () => {
  const html=render('Pay $20 or $30. `$x_1$`\n```js\nconst x = "$x_2$";\n```\nUnfinished $PGI_2');
  assert.doesNotMatch(html,/katex/);
  assert.match(html,/Pay \$20 or \$30/);
  assert.match(html,/\$x_1\$/);
  assert.match(html,/\$PGI_2/);
});

test('untrusted links and invalid formulas do not produce active HTML', () => {
  const html=render('$\\href{javascript:alert(1)}{click}$ and $\\badcommand{<script>}$');
  assert.doesNotMatch(html,/<a |<script>/);
});

test('short scientific labels inherit the text style while equations retain KaTeX', () => {
  const labels = render('Thromboxane $A_2$ ($TXA_{2}$), $PGE_2$ and $\\mathrm{PGI}_2$.');
  assert.equal(labels.match(/<sub /g)?.length, 4);
  assert.doesNotMatch(labels, /katex|overflow-x-auto|align-middle/);
  const equation = render('$x_2 + y_2$');
  assert.match(equation, /<msub>/);
  assert.doesNotMatch(equation, /overflow-x-auto/);
  assert.match(render('$$x_2 + y_2$$'), /overflow-x-auto/);
});
