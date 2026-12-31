// Bounded raw transaction + single-target, unmerged binary BRC-74 reader.
// Proof decoding is separate from the wallet's authority to issue a caller.
import {hash256, display, requireThat as check} from './headers.mjs'

const MAX=2100000000000000
function decode(s,limit){
  check(typeof s==='string' && s.length>0 && s.length<=limit*2 &&
    !(s.length%2) && /^[a-f0-9]+$/.test(s),'wire hex')
  return Buffer.from(s,'hex')
}
export function point(s){
  check(typeof s==='string' && /^[a-f0-9]{64}[._](0|[1-9][0-9]{0,9})$/i.test(s) &&
    Number(s.slice(65))<0xffffffff,'outpoint')
  return s.toLowerCase().replace('.','_')
}
class Cursor{
  constructor(b){this.b=b;this.i=0}
  take(n){
    check(n>=0 && n<=this.b.length-this.i,'truncated')
    this.i+=n
    return this.b.subarray(this.i-n,this.i)
  }
  u(n=1){return this.take(n).readUIntLE(0,n)}
  big(){const x=this.take(8).readBigUInt64LE();check(x<=BigInt(MAX),'value');return Number(x)}
  size(loose=false){
    const op=this.u()
    if(op<253)return op
    const v=op===255?this.big():this.u(op===253?2:4)
    check(loose||v>=(op===253?253:op===254?65536:4294967296),'noncanonical length')
    return v
  }
  finish(){check(this.b.length===this.i,'trailing data')}
}
function parse(raw,loose=false){
  const r=new Cursor(raw),value=()=>r.size(loose),version=r.u(4)
  const list=f=>{
    const n=value()
    check(n>0 && n<=4096,'transaction count')
    return Array.from({length:n},f)
  }
  const inputs=list(()=>({id:display(r.take(32)),vout:r.u(4),unlock:r.take(value()),seq:r.u(4)}))
  let sum=0
  const outputs=list(()=>{
    const sats=r.big()
    sum+=sats
    check(sum<=MAX,'total')
    return {sats,script:r.take(value())}
  })
  const locktime=r.u(4)
  r.finish()
  if(!loose)check(new Set(inputs.map(x=>x.id+'_'+x.vout)).size===inputs.length,'duplicate input')
  return {inputs,outputs,version,locktime,sum}
}
function looksLikeTx(bytes){
  try {parse(bytes,true);return true} catch {return false}
}
export const transaction=raw=>parse(decode(raw,2**21))
export function prove(item,chain){
  check(item && Object.keys(item).sort().join(',')==='bump,raw','proof fields')
  const b=decode(item.raw,2**21),r=new Cursor(decode(item.bump,4096))
  check(b.length!==64,'ambiguous leaf')
  let node=hash256(b)
  const id=display(node),height=r.size(),depth=r.u()
  check(depth>0 && depth<=32,'tree depth')
  const header=chain.at(height)
  check(header?.height===height && chain.tip.height-height+1>=6,'insufficient depth')
  let index
  for(let level=0;level<depth;level++){
    const n=r.size()
    check(n===(level?1:2),'unmerged path only')
    const nodes=Array.from({length:n},()=>{
      const pos=r.size(),flag=r.u()
      check(pos<2**(depth-level) && flag<=2 && (flag!==1 || pos%2===1),'node geometry')
      return {pos,flag,digest:flag===1?null:r.take(32)}
    })
    if(level===0){
      const leaf=nodes.find(x=>x.flag===2)
      check(leaf?.digest.equals(node),'transaction leaf')
      index=leaf.pos
    }
    const at=Math.floor(index/2**level),left=at%2===1
    const sibling=nodes.find(x=>x.pos===(left?at-1:at+1))
    check(sibling && sibling.flag!==2,'missing sibling')
    const other=sibling.digest??node
    check(!(left && other.equals(node)),'left duplicate')
    const pair=Buffer.concat(left?[other,node]:[node,other])
    check(!looksLikeTx(pair),'ambiguous internal step')
    node=hash256(pair)
  }
  r.finish()
  check(display(node)===header.root,'Merkle root')
  return {...parse(b),id,height,index,block:header.id,confirmations:chain.tip.height-height+1}
}
export function inspect(packet,chain){
  check(packet && Object.keys(packet).join(',')==='proofs' && Array.isArray(packet.proofs)
    && packet.proofs.length>=1 && packet.proofs.length<=32,'packet')
  const positions=new Set(),map=new Map()
  let size=0
  for(const proof of packet.proofs){
    size+=proof?.raw?.length
    check(size<=8*1024*1024,'evidence budget')
    const tx=prove(proof,chain),slot=tx.height+'/'+tx.index
    check(!positions.has(slot) && !map.has(tx.id),'duplicate proof')
    positions.add(slot)
    map.set(tx.id,tx)
  }
  return map
}
export function get(map,p) {
  const s=point(p),tx=map.get(s.slice(0,64)),index=Number(s.slice(65))
  check(tx?.outputs[index],'missing outpoint')
  return {tx,index,out:tx.outputs[index]}
}
// Require every input of each one-sat hop, even inputs after the assigned sat.
// Stop before the inputs of the confirmed, multi-sat funding boundary.
export function trace(map,release){
  let cursor=point(release)
  const visited=new Set(),used=new Set(),path=[]
  for(;;){
    const {tx,index,out}=get(map,cursor)
    check(!visited.has(cursor) && out.sats===1,'bad one-sat hop')
    visited.add(cursor);used.add(tx.id);path.push(cursor)
    const offset=tx.outputs.slice(0,index).reduce((v,o)=>v+o.sats,0)
    let total=0,prev,amount
    for (const i of tx.inputs){
      const p=i.id+'_'+i.vout, {tx:parent,out:source}=get(map,p)
      check(parent.height<tx.height || (parent.height===tx.height && parent.index<tx.index),'parent order')
      used.add(parent.id)
      const next=total+source.sats
      check(next<=MAX,'input sum')
      if(total<=offset && offset<next){prev=p;amount=source.sats}
      total=next
    }
    check(prev && total>=tx.sum,'unassigned sat or deficit')
    if(amount>1){
      check(map.size===used.size,'unrelated evidence')
      return {origin:cursor,path,source:prev,sourceSats:amount}
    }
    cursor=prev
  }
}
export const p2pkh=script=>script.length===25 && script.subarray(0,3).toString('hex')==='76a914' &&
  script.subarray(23).toString('hex')==='88ac'
// Metadata after a bare RETURN is allowed only in historical inspection, never app admission.
export function inscription(out,history=false){
  check(out.sats===1,'not one sat')
  const r=new Cursor(out.script)
  check(p2pkh(r.take(25)) && r.u()===0 && r.u()===99,'P2PKH ordinal')
  function push(){
    const op=r.u()
    check(op<=78,'push')
    const len=op<76?op:r.u(2**(op-76))
    check(op<76||len>=(op===76?76:op===77?256:65536),'nonminimal push')
    return r.take(len)
  }
  const tag=t=>{const op=r.u();check(op===(t?81:0)||(op===1 && r.u()===t),'tag')}
  check(push().equals(Buffer.from('ord')),'envelope')
  tag(1)
  const mime=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(push())
  tag(0)
  const body=push()
  check(r.u()===104,'end envelope')
  if(history && r.i<r.b.length)check(r.u()===106,'metadata')
  else r.finish()
  return {mime,body}
}
