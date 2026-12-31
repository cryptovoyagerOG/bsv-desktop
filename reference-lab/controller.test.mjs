import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createReferenceController,allowedSender} from './controller.mjs'
const c=createReferenceController()
const sleep=ms=>new Promise(r=>setTimeout(r,ms))
async function wait(fn){for(let i=0;i<100;i++){let r=fn();if(r)return r;await sleep(50)}throw Error('timeout')}
const start=(name,route)=>c.start({name,route})
const prompt=()=>wait(()=>c.info().pending)
const finish=()=>wait(()=>!c.info().active&&c.info().last)
const answer=(p,choice)=>c.decide({requestID:p.requestID,choice})
test('main-frame identity, cross-origin, iframe, different-window and path confusion',()=>{
  const expected='file:///verified/index.html'
  const mainFrame={url:expected};const wc={mainFrame,getURL:()=>expected}
  assert(allowedSender({sender:wc,senderFrame:mainFrame},wc,expected))
  assert(!allowedSender({sender:wc,senderFrame:{url:expected}},wc,expected))
  assert(!allowedSender({sender:{},senderFrame:mainFrame},wc,expected))
  for(const url of ['https://gateway.invalid','file:///verified/index.html?x','file:///verified/alt.html','file:///verified/index.html#f']){
    mainFrame.url=url;assert(!allowedSender({sender:wc,senderFrame:mainFrame},wc,expected))
  }
  mainFrame.url=expected;wc.getURL=()=> 'https://gateway.invalid'
  assert(!allowedSender({sender:wc,senderFrame:mainFrame},wc,expected))
})
test('reject unknown bookmark, caller-selected URL, tamper and swapped delivery without consent',()=>{
  for(const [name,route] of [['beacon','https://example.invalid'],['__proto__','A'],['beacon','swapped'],['beacon','tampered']]){
    assert.equal(start(name,route).last.ok,false);assert(!c.info().pending)
  }
  assert.throws(()=>c.start({name:'beacon',route:'A',originator:'gateway.invalid'}),/unexpected/)
})
test('same app across proof deliveries, distinct app, grant revocation and replay',async()=>{
  start('beacon','A');const first=await prompt()
  assert.equal(answer(first,'session').accepted,true)
  let out=await finish();assert.equal(out.value,42)
  assert.equal(c.info().grants.length,1)
  start('beacon','B');out=await finish();assert.equal(out.value,42);assert(!c.info().pending)
  start('beacon','archive');out=await finish();assert.equal(out.value,42);assert(!c.info().pending)
  c.start({name:'cadence',route:'B'});const second=await prompt()
  assert.notEqual(first.release,second.release);assert(!answer(first,'session').accepted)
  assert(answer(second,'once').accepted);out=await finish();assert.equal(out.value,8)
  c.revoke({name:'beacon'});assert.equal(c.info().grants.length,0)
  start('beacon','B');const third=await prompt();assert(answer(third,'deny').accepted)
  out=await finish();assert(!out.ok)
})
test('ticket mock explicit one-time approval, challenge replay, wrong amount/authority',()=>{
  c.requestMock({name:'beacon',route:'archive',operation:'ownership'})
  const p=c.info().pending
  assert.throws(()=>answer(p,'session'),/one-time/)
  assert(answer(p,'once').accepted);assert(c.info().last.receipt.mock)
  assert(!c.info().last.receipt.realSignature);assert(!answer(p,'once').accepted)
  const balance=c.info().mockBalance
  assert.throws(()=>c.requestMock({name:'beacon',route:'archive',operation:'payment',amount:200}),/unexpected/)
  c.requestMock({name:'cadence',route:'A',operation:'payment'})
  const q=c.info().pending
  assert.notEqual(q.challenge,p.challenge);assert(!answer(p,'once').accepted)
  assert.equal(q.amount,25);assert(answer(q,'once').accepted)
  assert.equal(c.info().mockBalance,balance-25);assert(!c.info().last.receipt.realPayment)
  assert(!answer(q,'once').accepted);assert.equal(c.info().mockBalance,balance-25)
  c.requestMock({name:'cadence',route:'A',operation:'payment'})
  const r=c.info().pending;c.reset();assert(!answer(r,'once').accepted)
  assert.equal(c.info().mockBalance,balance-25)
})
