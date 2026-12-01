import { generateText, isStepCount } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createEvidenceBriefTool, buildFactCard } from '../src/index.mjs';
import { runThroughSdk } from '../src/sdk-runner.mjs';
import { syntheticBrief, syntheticEvidence, NOW } from '../fixtures/synthetic.mjs';
test('real AI SDK generateText invokes exported tool exactly once with no hosted model',async()=>{
  let calls=0;const client={fetchBrief:async()=>{calls++;return{body:syntheticBrief(),evidence:syntheticEvidence()};}};
  const card=await runThroughSdk(createEvidenceBriefTool({client,now:()=>NOW}));
  assert.equal(calls,1);assert.equal(card.coins.length,4);assert.equal(card.coins[0].change24h,null);assert(card.quality.warnings.some(x=>x.includes('nulls are retained')));
});
test('direct execute validates schema before calling a client',async()=>{
  const t=createEvidenceBriefTool({client:{fetchBrief:async()=>assert.fail('must not call')}});
  await assert.rejects(t.execute({maxAgeMinutes:0}));
  await assert.rejects(t.execute({url:'https://attacker.invalid'}));
});
test('freshness/provenance findings preserve figures and time zone',()=>{
  const b=syntheticBrief();b.data.asOf='2026-11-01T00:00:00Z';b.data.coins[0].priceSource='unexpected';
  const card=buildFactCard(b,syntheticEvidence(),{now:NOW});
  assert(card.quality.warnings.some(x=>x.includes('age limit')));
  assert(card.quality.warnings.some(x=>x.includes('priceSource')));
  assert.equal(card.calendar.events[0].time,null);assert(card.calendar.documentedTimeBasis.includes('Eastern'));assert.equal(card.coins[0].price,10);
});
test('source schema errors are errors rather than fabricated results',()=>{
  const b=syntheticBrief();b.data.coins[0].price='unknown';assert.throws(()=>buildFactCard(b,syntheticEvidence(),{now:NOW}));
});
test('model-facing output contains receipt only, never purchased research',async()=>{
  const t=createEvidenceBriefTool({client:{fetchBrief:async()=>({body:syntheticBrief(),evidence:syntheticEvidence()})},now:()=>NOW});
  const card=await t.execute({});const out=await t.toModelOutput({output:card});
  const s=JSON.stringify(out);assert(!s.includes('coins'));assert(!s.includes('Invented test event'));assert(s.includes(card.evidence.transaction));
});

test('actual SDK follow-up prompt receives only receipt metadata, not purchased research',async()=>{
  let modelCalls=0;const model=new MockLanguageModelV4({doGenerate:async options=>{
    modelCalls++;
    if(modelCalls===2){const prompt=JSON.stringify(options.prompt);assert(prompt.includes('0x'+'b'.repeat(64)));assert(!prompt.includes('Invented test event'));assert(!prompt.includes('test-btc'));}
    return {content:modelCalls===1?[{type:'tool-call',toolCallId:'one',toolName:'evidenceBrief',input:'{}'}]:[{type:'text',text:'Receipt retained locally.'}],finishReason:{unified:modelCalls===1?'tool-calls':'stop',raw:modelCalls===1?'tool_calls':'stop'},usage:{inputTokens:{total:0},outputTokens:{total:0}},warnings:[]};
  }});
  const t=createEvidenceBriefTool({client:{fetchBrief:async()=>({body:syntheticBrief(),evidence:syntheticEvidence()})},now:()=>NOW});
  await generateText({model,prompt:'Call once.',tools:{evidenceBrief:t},stopWhen:isStepCount(2),maxRetries:0});assert.equal(modelCalls,2);
});
