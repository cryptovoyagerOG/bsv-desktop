import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {dataset} from './Ouroboros-Mainnet/reference/src/dataset.mjs'
import {evaluate,mainnetLoader,runtimeHash,runtime} from './Ouroboros-Mainnet/reference/src/caller.mjs'
import {sha,hash256,display} from './Ouroboros-Mainnet/reference/src/headers.mjs'
const local=p=>readFileSync(new URL(p,import.meta.url))
const vectors=JSON.parse(local('./0289-vectors.json'))
const {chain,observed}=dataset(fileURLToPath(new URL('./Ouroboros-Mainnet/headers/',import.meta.url)))
assert.equal(chain.tip.id,vectors.tipId)
assert.equal(chain.tip.height,vectors.tipHeight)
assert.equal(sha(runtime()),vectors.runtimeDigest)
assert.equal(runtimeHash,vectors.runtimeDigest)
assert.equal(observed.headersSha256,vectors.archiveSHA256)
const results=[]
for(const row of vectors.mainnet){
  const pin={origin:row.origin,release:row.release,digest:row.manifestDigest,aggregate:row.aggregateDigest,runtimeHash}
  assert.equal(sha(row.manifest),row.manifestDigest)
  const expected=['ouroboros-2','bsv-main',row.origin,row.release,row.manifestDigest,'dial-1',runtimeHash].join(':')
  assert.equal(expected,row.subject)
  for(const [src,packet] of Object.entries(row.packets)){
    const bytes=local('./Ouroboros-Mainnet/'+row.name+'/'+src+'.json')
    assert.equal(sha(bytes),row.packetSHA256[src]);assert.deepEqual(JSON.parse(bytes),packet)
    assert(packet.proofs.some(p=>display(hash256(Buffer.from(p.raw,'hex')))+'_0'===row.release))
    const r=evaluate(pin,packet,chain)
    assert.equal(r.subject,expected);assert.equal(r.block,row.block);assert.equal(r.height,row.height)
    assert.equal(r.cap,row.capability);assert.equal(r.code,row.programHex)
    assert.equal(r.dial,Buffer.from(row.dialHex,'hex').readUInt32LE())
  }
  const other=vectors.mainnet.find(x=>x.name!==row.name)
  assert.throws(()=>evaluate(pin,other.packets.woc,chain))
  const tamper=structuredClone(row.packets.woc),proof=tamper.proofs.find(p=>p.raw.includes(row.programHex))
  assert(proof);proof.raw=proof.raw.replace(row.programHex,'f'+row.programHex.slice(1))
  assert.throws(()=>evaluate(pin,tamper,chain))
  results.push(expected)
  console.log('PASS',row.name,row.release,'block',row.height,'three independent delivery packet copies; swapped and tampered denied')
}
assert.equal(new Set(results).size,2)
assert.throws(()=>mainnetLoader([chain],{...observed,observedAt:0}),/stale or future view/)
try {const g=mainnetLoader([chain],observed);g.retire();console.log('Snapshot still within freshness gate; no live handles created.')}
catch(e){assert.match(e.message,/stale or future view/);console.log('PASS archived chain is stale; live admission refused')}
console.log('PASS immutable principal vectors and public SPV evidence; zero wallet operations')
