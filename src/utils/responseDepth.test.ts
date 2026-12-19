import test from 'node:test';
import assert from 'node:assert/strict';
import { completeAnswer, cutoffNotice, reportGuidance } from './responseDepth';
import { parseMarkdownBlocks } from './markdown';

test('requests for depth activate extra coverage without stretching ordinary answers', () => {
  assert.match(reportGuidance('Give a sophisticated visual analysis of all 19 nights'), /quantify/);
  assert.match(reportGuidance('1. Goals\n2. Risks\n3. Costs'), /numbered/);
  assert.equal(reportGuidance('Give me a dashboard but keep it brief'), '');
  assert.equal(reportGuidance('How are you?'), '');
  assert.match(reportGuidance('Explain in 2000 words'), /as much space/);
  assert.equal(reportGuidance('Explain in 50 words'), '');
});

test('only provider-confirmed output limits get a warning, outside partial visuals', () => {
  for (const reason of ['stop','STOP','SAFETY',undefined]) assert.equal(cutoffNotice(reason,'Hello'), '');
  for (const reason of ['length','MAX_TOKENS']) {
    const answer = 'Intro\n```visual\n{"type":';
    const blocks = parseMarkdownBlocks(answer + cutoffNotice(reason,answer));
    assert.equal(blocks.at(-1)?.type,'blockquote');
    assert.match(cutoffNotice(reason,''), /output limit/);
  }
});


test('same reply can continue through a split visual and an echoed paragraph', async () => {
  for (const reason of ['length','MAX_TOKENS']) {
    const first = '## Result\n```visual\n{"title":"Long report","type":"ba';
    const rest = 'r","rows":[["A",1],["B",2]]}\n```\n';
    const emitted: string[] = [];
    const answer = await completeAnswer({text:first,reason}, async previous => {
      assert.equal(previous,first);
      return {text:first.slice(-35)+rest,reason:'STOP'};
    },new AbortController().signal, delta=>emitted.push(delta));
    assert.equal(answer,first+rest);
    assert.equal(emitted.join(''),rest);
    assert.equal(parseMarkdownBlocks(answer)[1].type,'code');
  }
});

test('short or safety stops and cancelled requests never call the provider again', async () => {
  let calls = 0;
  const ctrl = new AbortController();
  for (const reason of ['STOP','stop','SAFETY',undefined,'length']) {
    if (reason === 'length') ctrl.abort();
    assert.equal(await completeAnswer({text:'Hi',reason},async()=>{ calls++; return {text:'oops'}; },ctrl.signal),'Hi');
  }
  assert.equal(calls,0);
});

test('bounded continuation preserves partial answers on limits, errors or repetition', async () => {
  let calls=0;
  const signal=new AbortController().signal;
  const first={text:'Start',reason:'length'};
  const answer=await completeAnswer(first,async()=>({text:' part '+(++calls),reason:'length'}),signal);
  assert.equal(calls,2);
  assert.match(answer,/Start part 1 part 2.*output limit/s);
  for(const resume of [async()=>first,async()=>{throw Error('offline');}]) {
    assert.equal(await completeAnswer(first,resume,signal),first.text+cutoffNotice('length',first.text));
  }
});
