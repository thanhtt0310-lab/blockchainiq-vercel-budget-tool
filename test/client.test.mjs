import test from 'node:test';
import assert from 'node:assert/strict';
import { privateKeyToAccount } from 'viem/accounts';
import { createFixedBriefClient, validateQuote, RESOURCE_URL, PAY_TO, USDC } from '../src/client.mjs';
import { syntheticBrief, NOW } from '../fixtures/synthetic.mjs';
const account = privateKeyToAccount('0x'+'11'.repeat(32)); // Public throwaway TEST key, never fund.
const header = o => Buffer.from(JSON.stringify(o)).toString('base64');
function quote() { return { x402Version:2, resource:{url:RESOURCE_URL}, accepts:[{scheme:'exact',network:'eip155:8453',asset:USDC,payTo:PAY_TO,amount:'10000',maxTimeoutSeconds:300,extra:{name:'USD Coin',version:'2'}}] }; }
function journal() { return { begun:false, stages:[], async runExclusive(fn){return fn();},async hasAttempt(){return this.begun;},async begin(i){assert.equal(this.begun,false);this.begun=true;this.intent=i;},async record(stage,data){this.stages.push({stage,data});} }; }
function setup({ q=quote(), paidStatus=200, failDispatch=false, failBody=false, wrongSigner=false }={}) {
  const j=journal(); let calls=0, signs=0; const options=[];
  const client=createFixedBriefClient({payer:account.address,journal:j,now:()=>NOW,
    signAuthorization:async x=>{signs++;assert(j.begun);assert.equal(x.resourceUrl,RESOURCE_URL);assert.equal(x.authorization.value,'10000');assert.equal(x.authorization.validAfter,'0');return (wrongSigner?privateKeyToAccount('0x'+'22'.repeat(32)):account).signTypedData({domain:x.domain,types:x.types,primaryType:x.primaryType,message:x.authorization});},
    fetchImpl:async(url,opt)=>{calls++;options.push(opt);assert.equal(url,RESOURCE_URL);assert.equal(opt.redirect,'error');
      if(calls===1)return new Response('{}',{status:402,headers:{'payment-required':header(q)}});
      if(failDispatch)throw new Error('simulated connection loss');
      return new Response(failBody ? new ReadableStream({pull(c){c.error(new Error('synthetic body reset'));}}) : JSON.stringify(syntheticBrief()),{status:paidStatus,headers:{'content-type':'application/json','payment-response':header({success:true,network:'eip155:8453',payer:account.address,transaction:'0x'+'aa'.repeat(32)})}});
    }});
  return {client,j,options,get calls(){return calls;},get signs(){return signs;}};
}
test('one exact payment through injected signer, response privately captured, repeat denied',async()=>{
  const s=setup();const r=await s.client.fetchBrief();
  assert.equal(s.calls,2);assert.equal(s.signs,1);assert.equal(r.evidence.amountAtomic,'10000');
  assert.equal(r.evidence.settlementStatus,'merchant_reported_not_independently_verified');
  assert(s.j.stages.find(x=>x.stage==='response').data.bodyBase64);
  await assert.rejects(s.client.fetchBrief(),/ALREADY_USED/);assert.equal(s.calls,2);
});
test('wrong amount, recipient, chain, token, domain, transfer method and resource rejected before signer',async t=>{
  const edits=[
    q=>q.accepts[0].amount='10001',q=>q.accepts[0].payTo=account.address,q=>q.accepts[0].network='eip155:84532',
    q=>q.accepts[0].asset=account.address,q=>q.accepts[0].extra.version='1',q=>q.resource.url=RESOURCE_URL+'?tip=1',
    q=>q.accepts[0].extra.assetTransferMethod='permit2',q=>q.accepts[0].maxTimeoutSeconds=3600,
  ];
  for(const change of edits)await t.test(change.toString(),async()=>{const q=quote();change(q);const s=setup({q});await assert.rejects(s.client.fetchBrief());assert.equal(s.signs,0);assert.equal(s.calls,1);assert.equal(s.j.begun,false);});
});
test('missing assetTransferMethod accepted as standard documented EIP3009',()=>{assert.equal(validateQuote(quote()).amount,'10000');});
test('unknown paid request outcome consumes single-attempt guard',async()=>{
  const s=setup({failDispatch:true});await assert.rejects(s.client.fetchBrief());await assert.rejects(s.client.fetchBrief());assert.equal(s.calls,2);assert.equal(s.signs,1);
});
test('wrong private key signature denied before paid dispatch',async()=>{
  const s=setup({wrongSigner:true});await assert.rejects(s.client.fetchBrief(),/NOT_FROM_PINNED/);assert.equal(s.calls,1);assert(s.j.begun);
});
test('paid HTTP failure captured and never paid again',async()=>{
  const s=setup({paidStatus:500});await assert.rejects(s.client.fetchBrief(),/PAID_HTTP_FAILURE/);assert.equal(s.j.stages.find(x=>x.stage==='response').data.status,500);await assert.rejects(s.client.fetchBrief());assert.equal(s.signs,1);
});
test('existing durable attempt blocks before even the quote',async()=>{
  const j=journal();j.begun=true;const client=createFixedBriefClient({payer:account.address,journal:j,signAuthorization:async()=>assert.fail(),fetchImpl:async()=>assert.fail()});await assert.rejects(client.fetchBrief(),/EXISTING_ATTEMPT/);
});

test('body reset preserves status and payment receipt before reading, without repeat payment',async()=>{
  const s=setup({failBody:true});await assert.rejects(s.client.fetchBrief());
  const captured=s.j.stages.find(x=>x.stage==='response-headers').data;
  assert.equal(captured.status,200);assert(captured.headers['payment-response']);
  await assert.rejects(s.client.fetchBrief());assert.equal(s.calls,2);assert.equal(s.signs,1);
});
