// Mainnet only. Header data is copied once and stays private to the tracker.
// Constants and integer rules follow SV Node src/{pow,chainparams}.cpp.
import {hash} from 'node:crypto'
export function requireThat(ok, reason) { if(!ok) throw Error(reason) }
export const sha=b=>hash('sha256',b,'hex')
export const hash256=b=>hash('sha256',hash('sha256',b,'buffer'),'buffer')
export const display=b=>Buffer.from(b).reverse().toString('hex')
const SPACE=1n<<256n, LIMIT=(1n<<224n)-1n
const anchors=new Map([
  [0, '000000000019d6689c085ae165831e934ff763ae46a2a6c172b3f1b60a8ce26f'],
  [478558,'0000000000000000011865af4122fe3b144e2cbeea86142e8ff2fb4107352d43'],
  [504031,'0000000000000000011ebf65b60d0a3de80b8175be709d653b4c1a1beeb6ab9c'],
  [556767,'000000000000000001d956714215d96ffc00e0afda4cd0a96c96f8d802b1662b'],
  [916817,'00000000000000002530fb16feba5e3beffd243e5ba89264f27f0f425cbd5436']
])
export function target(bits) {
  const shift=8*((bits>>>24)-3)
  requireThat((bits&0x800000)===0 && shift<=256,'negative or overflow target')
  const t=BigInt(bits&0x7fffff)<<BigInt(shift)
  requireThat(t>0n && t<=LIMIT,'target range')
  return t
}
function compact(n){
  if(n>LIMIT)n=LIMIT
  let length=Math.ceil(n.toString(16).length/2)
  let word=Number(n>>BigInt(8*(length-3)))
  if(word>=0x800000){word>>>=8;length++}
  return length*0x1000000+word
}
const bound=(x,a,b)=>Math.max(a,Math.min(b,x))
function median(times,end) {
  const a=times.slice(Math.max(0,end-10),end+1)
  return a.sort()[a.length>>1]
}
function middle(times,h){
  // Tie order is significant in the three-header selection rule.
  let i=h-2,j=h-1,k=h
  if(times[i]>times[k])[i,k]=[k,i]
  if(times[i]>times[j])[i,j]=[j,i]
  if(times[j]>times[k])[j,k]=[k,j]
  return j
}
function required(h,prior,t,work){
  if(!h)return 0x1d00ffff
  const last=h-1
  if(last>=504031) {
    const a=middle(t,last-144), b=middle(t,last)
    const elapsed=bound(t[b]-t[a],43200,172800)
    const rate=(work[b]-work[a])*600n/BigInt(elapsed)
    return compact((SPACE-rate)/rate)
  }
  if(h%2016===0){
    const elapsed=bound(t[last]-t[h-2016],302400,4838400)
    return compact(target(prior)*BigInt(elapsed)/1209600n)
  }
  if(prior!==0x1d00ffff && median(t,last)-median(t,h-7)>=43200){
    const old=target(prior)
    return compact(old+(old>>2n))
  }
  return prior
}

const validated=new WeakSet()
export function validateHeaders(raw,now=Math.floor(Date.now()/1000)){
  requireThat(Buffer.isBuffer(raw) && raw.length%80===0 && raw.length>916817*80 &&
    raw.length<=2000000*80 && Number.isSafeInteger(now),'header file')
  const bytes=Buffer.from(raw), count=bytes.length/80
  const t=new Uint32Array(count), work=new Array(count)
  let prev=Buffer.alloc(32), prior=0, sum=0n
  for(let h=0;h<count;h++){
    const view=bytes.subarray(h*80,h*80+80)
    if(!prev.equals(view.subarray(4,36)))throw Error('link at '+h)
    t[h]=view.readUInt32LE(68)
    if(t[h]>now+7200 || (h && t[h]<=median(t,h-1)))throw Error('time at '+h)
    const bits=view.readUInt32LE(72)
    if(bits!==required(h,prior,t,work))throw Error('difficulty at '+h)
    const threshold=target(bits)
    prev=hash256(view)
    const id=display(prev)
    if(BigInt('0x'+id)>threshold)throw Error('proof of work at '+h)
    if(anchors.has(h) && anchors.get(h)!==id)throw Error('checkpoint at '+h)
    work[h]=sum+=SPACE/(threshold+1n)
    prior=bits
  }
  function at(height){
    requireThat(Number.isSafeInteger(height) && height>=0 && height<count,'missing header')
    const v=bytes.subarray(height*80,height*80+80)
    return Object.freeze({height,id:display(hash256(v)),root:display(v.subarray(36,68)),
      time:t[height],bits:v.readUInt32LE(72),chainwork:work[height].toString(16).padStart(64,'0')})
  }
  const view=Object.freeze({at,tip:at(count-1),network:'bsv-main'})
  validated.add(view)
  return view
}
export function strongest(candidates){
  requireThat(candidates.length>0 && candidates.every(c=>validated.has(c)),'unvalidated header view')
  const [best,...rest]=[...candidates].sort((x,y)=>x.tip.chainwork===y.tip.chainwork?0:x.tip.chainwork>y.tip.chainwork?-1:1)
  for(const c of rest)requireThat(c.tip.chainwork!==best.tip.chainwork || c.tip.id===best.tip.id,'equal-work conflict')
  return best
}

// Sources are wallet observations made outside the content transport. This is a
// short admission lease on a snapshot, never a claim to know all possible forks.
export function assertFresh(chain,observation,now=Math.floor(Date.now()/1000)){
  requireThat(validated.has(chain),'unvalidated header view')
  const {tip}=chain, {observedAt,woc,bitails,babbage}=observation
  requireThat(Number.isSafeInteger(now) && Number.isSafeInteger(observedAt) &&
    now>=observedAt && now-observedAt<=900 && now-tip.time<=7200 && tip.time<=now+7200,'stale or future view')
  requireThat(woc.chain==='main' && woc.blocks===tip.height && woc.bestblockhash===tip.id &&
    woc.chainwork===tip.chainwork && bitails.height===tip.height && bitails.hash===tip.id &&
    babbage===tip.id,'independent tips disagree')
}
