// Disposable reference wallet: historical inclusion proof, simulated grants.
// No production wallet imports, HTTP BRC-100 methods, keys, signatures or broadcast.
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {randomUUID} from 'node:crypto'
import {Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {dataset,json} from './evidence/Ouroboros-Mainnet/reference/src/dataset.mjs'
import {evaluate,mainnetLoader,runtimeHash} from './evidence/Ouroboros-Mainnet/reference/src/caller.mjs'
import {desktopBroker} from './evidence/Ouroboros-Mainnet/reference/adoption/desktop.mjs'
const root=fileURLToPath(new URL('./evidence/Ouroboros-Mainnet/',import.meta.url))
const ids=Object.freeze({
  beacon:'28e56e6bd32664105601ac4135af8b8d7b2f4d13ec55ea3d8b3c8aa7830dbcd2_0',
  cadence:'f9e5ce4b02bda6a72211abe361a691e99ccf0d8203b635953cf19e977bfc240e_0'
})
const sources=Object.freeze({A:'woc',B:'jungle',archive:'archive',swapped:'jungle',tampered:'woc'})
const assert=(v,m)=>{if(!v)throw Error(m)}
const own=(o,k)=>typeof k==='string'&&Object.hasOwn(o,k)
export function allowedSender(event,webContents,expectedURL){
  return !!event && event.sender===webContents && event.senderFrame===webContents.mainFrame &&
    event.senderFrame.url===expectedURL && webContents.getURL()===expectedURL
}
function shapes(x,fields){
  assert(x&&typeof x==='object'&&Object.keys(x).sort().join(',')===fields,'unexpected arguments')
}
export function createReferenceController(){
  const {chain,observed}=dataset(join(root,'headers'))
  const vectors=json('baseline/fixtures/vectors.json')
  const verified=new WeakSet()
  let epoch={},pending=null,job=null,last=null,receipts=[],mockBalance=100
  const routes=new Set(['A','B','archive','swapped','tampered'])
  let liveViewFresh=false
  try {const loader=mainnetLoader([chain],observed);liveViewFresh=true;loader.retire()}catch{}
  const mockSubject=i=>i.subject.replace(':bsv-main:',':rehearsal:')
  function image(name,route){
    assert(own(ids,name)&&own(sources,route)&&routes.has(route),'unknown immutable bookmark or route')
    const fileName=route==='swapped'?(name==='beacon'?'cadence':'beacon'):name
    const raw=readFileSync(join(root,fileName,sources[route]+'.json'))
    assert(raw.length<9*1024*1024,'too large')
    const packet=JSON.parse(raw)
    if(route==='tampered'){
      const proof=packet.proofs.find(p=>p.raw.includes(vectors[name].program))
      assert(proof,'missing program')
      proof.raw=proof.raw.replace(vectors[name].program,'f'+vectors[name].program.slice(1))
    }
    const checked=evaluate({origin:ids[name],release:ids[name],digest:vectors[name].sha256,
      aggregate:vectors[name].aggregate,runtimeHash},packet,chain)
    // Only this isolated mock authority can accept the historical snapshot.
    // Never add these re-labelled handles to a real wallet or mainnetLoader.
    const m=Object.freeze({...checked,subject:mockSubject(checked),mainnetSubject:checked.subject})
    verified.add(m)
    return m
  }
  function clearPending(){
    if(!pending)return
    const p=pending;pending=null;p.answer('deny')
  }
  const broker=desktopBroker({
    rehearsal:true,
    current:i=>verified.has(i),
    epoch:()=>epoch,
    prompt:(detail,signal)=>new Promise(resolve=>{
      if(pending||signal.aborted){resolve('deny');return}
      const abort=()=>{if(pending?.requestID===detail.requestID)clearPending()}
      const answer=choice=>{signal.removeEventListener('abort',abort);resolve(choice)}
      pending={...detail,kind:'read',answer}
      signal.addEventListener('abort',abort,{once:true})
    }),
    read:m=>m==='getNetwork'?{network:'mainnet'}:{height:chain.tip.height}
  })
  const info=()=>({
    mode:'HISTORICAL PROOF / MOCK WALLET ONLY', height:chain.tip.height,
    observedUTC:new Date(observed.observedAt*1000).toISOString(),liveViewFresh,
    active:job?{name:job.name,route:job.route,method:job.method,release:job.release}:null,
    last, pending:pending?Object.fromEntries(Object.entries(pending).filter(([k])=>k!=='answer')):null,
    grants:broker.grants().map(g=>({release:g.release,method:g.method,remainingMs:g.remainingMs})),
    mockBalance,receipts:[...receipts]
  })
  async function dial(j,verifiedImage){
    let channel,worker
    try{
      channel=broker.open(verifiedImage);j.channel=channel
      worker=new Worker(new URL('./evidence/Ouroboros-Mainnet/reference/test/node-worker.mjs',import.meta.url),
        {env:{},execArgv:[],resourceLimits:{maxOldGenerationSizeMb:48}})
      j.worker=worker
      const send=async m=>{
        const reply=once(worker,'message',{signal:AbortSignal.timeout(5000)})
        worker.postMessage(m);return (await reply)[0]
      }
      const sid=channel.sid
      const ready=await send({kind:'boot',sid,code:verifiedImage.code,dial:verifiedImage.dial})
      assert(ready.kind==='ready'&&ready.sid===sid&&job===j,'invalid boot')
      const req=await send({kind:'run',sid})
      assert(req.sid===sid&&req.method===verifiedImage.cap&&req.seq===1&&job===j,'invalid request')
      const reply=await channel.request(req)
      assert(job===j,'retired job')
      const done=await send(reply)
      assert(done.kind==='done'&&done.sid===sid&&done.seq===1&&job===j,'invalid result')
      last={ok:true,mode:'mock',name:j.name,route:j.route,release:j.release,subject:verifiedImage.mainnetSubject,method:j.method,value:done.value}
    }catch(e){if(job===j)last={ok:false,name:j.name,route:j.route,error:e.message}}
    finally{channel?.close();await worker?.terminate();if(job===j)job=null}
  }
  function start(args){
    shapes(args,'name,route');assert(!job&&!pending,'busy')
    try{
      const im=image(args.name,args.route)
      const j={name:args.name,route:args.route,method:im.cap,release:im.release}
      last=null;job=j;void dial(j,im)
    }catch(e){last={ok:false,name:args.name,route:args.route,error:e.message}}
    return info()
  }
  // A separately labelled hypothetical ticket workflow, NOT a capability of
  // the committed Beacon/Cadence programs. Never returns a real signature,
  // wallet attestation, payment or BRC-100 certificate.
  function requestMock(args){
    shapes(args,'name,operation,route');assert(!job&&!pending,'busy')
    assert(['ownership','payment'].includes(args.operation),'unsupported mock operation')
    const im=image(args.name,args.route),requestID=randomUUID(),challenge=randomUUID()
    const detail={kind:'ticket-mock',requestID,challenge,name:args.name,release:im.release,
      subject:im.mainnetSubject,operation:args.operation,asset:'disposable-fictional-fox',
      amount:args.operation==='payment'?25:0}
    pending={...detail,answer:choice=>{
      if(choice!=='once'){last={ok:false,error:'mock ticket declined'};return}
      if(detail.operation==='payment'){
        if(mockBalance<detail.amount){last={ok:false,error:'mock insufficient funds'};return}
        mockBalance-=detail.amount
      }
      const receipt=Object.freeze({...detail,mock:true,realSignature:false,realPayment:false,
        receiptID:randomUUID()})
      receipts.push(receipt);last={ok:true,mode:'mock-ticket',receipt}
    }}
    last=null;return info()
  }
  function decide(args){
    shapes(args,'choice,requestID')
    if(!pending||args.requestID!==pending.requestID)return {accepted:false}
    assert(['once','session','deny'].includes(args.choice),'invalid decision')
    if(pending.kind==='ticket-mock')assert(args.choice!=='session','mock tickets require one-time consent')
    const p=pending;pending=null;p.answer(args.choice)
    return {accepted:true}
  }
  function revoke(args){
    shapes(args,'name');assert(own(ids,args.name),'unknown bookmark')
    const i=image(args.name,'archive')
    broker.revoke(i.subject)
    if(pending?.release===i.release)clearPending()
    return info()
  }
  function reset(){
    epoch={};broker.reset();clearPending()
    const j=job;job=null;j?.channel?.close();void j?.worker?.terminate();last=null
    return info()
  }
  return Object.freeze({info,start,requestMock,decide,revoke,reset})
}
