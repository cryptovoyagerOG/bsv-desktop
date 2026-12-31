import {readFileSync} from 'node:fs'
import {inspect,get,trace,inscription,p2pkh,point} from './proof.mjs'
import {sha,assertFresh,strongest,requireThat as check} from './headers.mjs'

export const runtimeHash='f2a528d87a85339e17ee64ee9db3320ca5d7b65a3539755f27690bd9ad9943db'
export function runtime(){
  const b=readFileSync(new URL('../baseline/src/runner.js',import.meta.url))
  check(sha(b)===runtimeHash,'worker integrity')
  return b
}
function build(tx,main){
  check(tx.version===1 && tx.locktime===0 && tx.inputs.every(i=>i.seq===0xffffffff &&
    (!main || i.unlock.length>0)) && tx.outputs.length===4 && tx.outputs[3].sats>1 &&
    p2pkh(tx.outputs[3].script),'release layout')
  const types=['application/json','application/wasm','application/octet-stream']
  const [manifest,program,dial]=types.map((type,i)=>{
    const file=inscription(tx.outputs[i])
    check(type===file.mime,'content type')
    return file.body
  })
  const files=[['/app.wasm',sha(program)],['/dial.bin',sha(dial)]]
  const aggregate=sha(files.map(([p,h])=>h+' '+p+'\n').sort().join(''))
  check(manifest.length<2048,'manifest size')
  const {cap}=JSON.parse(manifest.toString('utf8'))
  check(cap==='getNetwork'||cap==='getHeight','scope')
  const canonical={profile:'ouroboros-1',runtime:'dial-1',cap,build:{metanetBuild:'1.0',files},aggregate}
  check(manifest.equals(Buffer.from(JSON.stringify(canonical))),'manifest or file mismatch')
  const code=program.toString('hex')
  check(/^0061736d01000000010b026000017f60027f7f017f0303020001070e020361736b0000047265616400010a0e020400410[1-3]0b070020002001(73|70|6a)0b$/.test(code),'Wasm profile')
  check(dial.length===4 && dial.readUInt32LE()>0 && dial.readUInt32LE()<=255,'dial')
  return {cap,digest:sha(manifest),code,dial:dial.readUInt32LE(),aggregate}
}

// Pure evidence evaluation. The resulting record is NEVER an authorization handle by itself.
export function evaluate(bookmark,packet,view){
  const origin=point(bookmark.origin),release=point(bookmark.release)
  check(origin.endsWith('_0') && release.endsWith('_0'),'profile slot')
  check(bookmark.runtimeHash===runtimeHash && sha(runtime())===runtimeHash,'runtime mismatch')
  const main=view.network==='bsv-main'
  const map=inspect(packet,view)
  check(trace(map,release).origin===origin,'wrong origin')
  const {tx}=get(map,release)
  if(release!==origin)build(get(map,origin).tx,main)
  const app=build(tx,main)
  check(bookmark.digest===app.digest && bookmark.aggregate===app.aggregate,'release commitment')
  const subject=['ouroboros-2',view.network,origin,release,app.digest,'dial-1',runtimeHash].join(':')
  return Object.freeze({subject,origin,release,...app,runtimeHash,block:tx.block,height:tx.height,tip:view.tip.id})
}

// This instance, created in the wallet, owns its receipt registry. Neither the chain view
// nor observations are accepted from the package. Explicit shutdown for any tip/epoch change.
export function mainnetLoader(chains,observations) {
  const chain=strongest(chains), witnesses=structuredClone(observations)
  const known=new WeakSet()
  let valid=true
  function fresh(){
    check(valid,'retired tracker')
    try{assertFresh(chain,witnesses)}catch(e){valid=false;throw e}
  }
  fresh()
  return Object.freeze({
    load(bookmark,packet){
      fresh()
      const image=evaluate(bookmark,packet,chain)
      fresh()
      known.add(image)
      return image
    },
    current(image){
      try {fresh();return known.has(image) && chain.at(image.height).id===image.block}
      catch{return false}
    },
    retire(){valid=false}
  })
}
