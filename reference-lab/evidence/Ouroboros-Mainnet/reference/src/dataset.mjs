import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {validateHeaders,assertFresh,sha,requireThat as check} from './headers.mjs'
export const local=p=>readFileSync(new URL('../'+p,import.meta.url))
export const json=p=>JSON.parse(local(p))
export function dataset(folder){
  const read=file=>folder?readFileSync(resolve(folder,file)):local('chain/'+file)
  const observed=JSON.parse(read('observations.json'))
  const raw=read('main.headers')
  check(sha(raw)===observed.headersSha256,'archive checksum')
  const chain=validateHeaders(raw)
  // Historical agreement only; current admission is separately evaluated.
  assertFresh(chain,observed,observed.observedAt)
  return {chain,observed}
}
