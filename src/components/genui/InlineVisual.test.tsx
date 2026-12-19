import test from 'node:test';
import assert from 'node:assert/strict';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarkdownRenderer } from '../MarkdownRenderer';
import { parseVisual } from './InlineVisual';

const fence = (body: string) => ['Before', '```visual', body, '```', 'After'].join('\n');

test('visuals render inside prose and escape model text', () => {
  for (const type of ['bar','line','donut','table','flashcards','cards','flow','timeline']) {
    const chart = ['bar','line','donut'].includes(type);
    const rows = chart ? [['A',1],['B',2]] : [['A','one'],['B','two']];
    const content = fence(JSON.stringify({ type, rows, columns: ['Name','Value'], title: '<script>' }));
    const html = renderToStaticMarkup(<MarkdownRenderer content={content}/>);
    assert.match(html, /Before.*<figure.*&lt;script&gt;.*<\/figure>.*After/s, type);
    assert.doesNotMatch(html, /<script>|<code>|NaN|Infinity/);
  }
});

test('incomplete visual stays hidden during streaming and readable on failure', () => {
  const content = '```visual\n{"title":';
  assert.match(renderToStaticMarkup(<MarkdownRenderer content={content} streaming/>), /Building visual/);
  assert.match(renderToStaticMarkup(<MarkdownRenderer content={content}/>), /couldn’t be displayed/);
  assert.match(renderToStaticMarkup(<MarkdownRenderer content={fence('{}').replace('visual','json')}/>), /<code>/);
});

test('rejects unsupported shapes and invalid chart data', () => {
  for (const type of ['donut','bar','line','html','table','flow']) {
    const rows = [['A',type === 'line' ? 'x' : 0],['B',type === 'bar' ? -1 : 0]];
    assert.equal(parseVisual(JSON.stringify({type, title:'Test', rows})), null);
  }
});

import { calculate } from './Dashboard';

const nights = Array.from({length:19},(_,i)=>[String(i+1), 5+i%5]);
const report = {
  type:'dashboard', title:'Illustrative sleep report', sections:[
    {type:'metrics',title:'Summary',rows:[['Sleep','5h 05m','Two blocks','amber']]},
    {type:'segments',title:'Intervals',series:['Sleep','Awake','Sleep'],colors:['blue','amber','blue'],rows:[['Morning',60,200,245]],unit:'min'},
    {type:'area',title:'Illustrative stages',levels:['Awake','Light','Deep','REM'],series:['Stage'],x:[0,60,260,300],rows:[['5:00',1],['6:00',0],['9:20',1],['10:00',2]],note:'Example only'},
    {type:'stack',title:'Breakdown',series:['A','B'],rows:[['First',20,40],['Second',10,90]],notes:['Short','Long']},
    {type:'table',title:'History',columns:['Day','Start','End','Total','A','B'],rows:[[1,'5 AM','1 PM',{text:'5h',tone:'red'},1,2]]},
    {type:'columns',title:'All 19 nights',series:['Hours'],rows:nights,tones:nights.map(([,n])=>Number(n)<6?'red':'green')},
    {type:'insights',title:'Takeaway',rows:[['Earlier','Sample change','→','green']]},
  ],
};
const render = (v:unknown) => renderToStaticMarkup(<MarkdownRenderer content={fence(JSON.stringify(v))}/>);

test('renders a combined report with 19 bars, interval widths, notes and highlighted cells',()=>{
  const html=render(report);
  for(const word of ['All 19 nights','Example only','text-red-700','Sample change','505 min','<polygon']) assert.ok(html.includes(word),word);
  assert.equal(html.match(/<rect[^>]*rx=/g)?.length,19);
  assert.doesNotMatch(html,/NaN|Infinity|<code>/);
});

test('advanced panels compose in nested layouts',()=>{
  for(const type of ['trend','mixed','radar','scatter','heatmap']){
    const plot={type,title:'Compare',series:['A','B'],rows:[['M',1,2],['T',4,3],['W',1,1]]};
    const html=render({type:'grid',title:'Grid',sections:[{type:'tabs',title:'View',sections:[plot]},
      {type:'expand',title:'Details',sections:[
        {type:'rings',title:'Goal',rows:[['Done',2,3,'green']]},
        {type:'diagram',title:'Map',rows:[['A',0,0],['B',1,0]],edges:[[0,1]]},
        {type:'calculator',title:'Total',operation:'product',result:'Cost',rows:[['Rate',1,10,1,2],['Hours',1,8,1,3]]},
      ]}]});
    assert.match(html,/<output>Cost <b>6/);
    assert.doesNotMatch(html,/NaN|Infinity|<code>/);
  }
  assert.equal(calculate('ratio',[1,0]),null);
  assert.equal(calculate('difference',[9,4]),5);
});

test('rejects invalid children, arbitrary styles, broken axes and excessive nesting',()=>{
  const plot=report.sections[2];
  for(const invalid of [{...plot,colors:['url(x)']},{...plot,x:[1,2,2,3]},{...plot,levels:['A','B']},
    {...report.sections[1],rows:[['A',0,0,0]]},{type:'diagram',title:'Map',rows:[['A',0,0]],edges:[[0,1]]}]){
    assert.equal(parseVisual(JSON.stringify({...report,sections:[invalid]})),null);
  }
  let deep:unknown=report;
  for(let i=0;i<5;i++) deep={type:'grid',title:'Nested',sections:[deep]};
  assert.equal(parseVisual(JSON.stringify(deep)),null);
});

test('discloses and isolates a bad section without losing the report',()=>{
  const html=render({...report,sections:[...report.sections,{type:'html',title:'<script>'}]});
  assert.match(html,/1 section could not be displayed/);
  assert.match(html,/All 19 nights/);
  assert.doesNotMatch(html,/script>|<code>/);
});

test('repairs common visual fences and trailing commas without changing strings',()=>{
  const body='{"type":"bar","title":"Keep ,]","rows":[["A",1],["B",2],],}';
  for(const content of [body,fence(body).replace('visual','json'),fence(body).replace('visual',''),'```visual '+body+'```']){
    const html=renderToStaticMarkup(<MarkdownRenderer content={content}/>);
    assert.match(html,/<figure.*Keep ,\]/s);
    assert.doesNotMatch(html,/<code>/);
  }
});

test('cut-off dashboards keep complete panels and broken visuals give readable fallback',()=>{
  const content='```visual\n{"type":"dashboard","title":"Stats","sections":['+JSON.stringify(report.sections[0])+',{"title":"Oops';
  const html=renderToStaticMarkup(<MarkdownRenderer content={content}/>);
  assert.match(html,/5h 05m.*cut off/s);
  assert.doesNotMatch(html,/Oops|<code>/);
  const bad=render({type:'columns',title:'History',rows:[['Day one',2]]});
  assert.match(bad,/Day one/);
  assert.doesNotMatch(bad,/<code>/);
});

test('mobile insights render icon names as fixed-width symbols and hide unknown tokens',()=>{
  const icons=['shield','sun','alert-triangle','circle','trending-up','alert-circle','zap','TrendingDown'];
  const html=render({type:'insights',title:'Report',rows:[...icons,'unknown-long-token','👩‍🚀'].map(icon=>['Heading','Explanation',icon,'green'])});
  assert.equal(html.match(/<svg/g)?.length,icons.length);
  assert.match(html,/shrink-0 items-center justify-center whitespace-nowrap/);
  assert.doesNotMatch(html,/unknown-long-token/);
  assert.match(html,/👩‍🚀/);
});

test('unfenced charts preserve neighbouring text and programming examples stay code',()=>{
  const content=['Intro',JSON.stringify(report.sections[0]),'Conclusion','```js','const x = 2;','```'].join('\n');
  assert.match(renderToStaticMarkup(<MarkdownRenderer content={content}/>),/Intro.*<figure.*Conclusion.*<code>const x = 2;/s);
});

test('ordinary Markdown remains formatted around dashboards during streaming and after completion',()=>{
  const content=[
    '## Findings', '**Important** and *emphasis* with [link](https://example.org)',
    '- First','- Second','','1. Step','2. Next','','> Note','','---',
    'Speed | Result','--- | ---:', 'A | **42**','',
    fence(JSON.stringify(report.sections[0])), '### Details', 'Use `value`.',
    '```ts','const x = 2;','```',
  ].join('\n');
  for(const streaming of [true,false]){
    const html=renderToStaticMarkup(<MarkdownRenderer content={content} streaming={streaming}/>);
    for(const tag of ['h3','strong','em','a','ul','ol','blockquote','hr','table','figure','h4','code','pre'])
      assert.match(html,new RegExp('<'+tag+'[ />]'),tag);
    assert.match(html,/text-align:right/);
    assert.doesNotMatch(html,/\*\*42\*\*/);
  }
});

test('explanatory cards use full-width inline definitions without individual boxes', () => {
  const html = render({type:'cards', title:'Classes', rows:[
    ['Short label','First explanation.'], ['A longer label with examples','Second explanation.'],
  ]});
  const list = html.match(/<dl.*?<\/dl>/s)?.[0] ?? '';
  assert.match(list, /inline font-semibold.*First explanation.*Second explanation/s);
  assert.equal(list.match(/<dd class="inline">/g)?.length,2);
  assert.doesNotMatch(list, /rounded-|border-|grid-cols|<details/);
});
