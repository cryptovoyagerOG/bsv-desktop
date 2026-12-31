// Test-only Node harness for the pinned browser worker. Only wallet-distributed
// bytes enter vm. The inspected app crosses the boundary as a Wasm byte string.
import {parentPort} from 'node:worker_threads'
import {runInNewContext} from 'node:vm'
import {runtime} from '../src/caller.mjs'
const self={}
runInNewContext(runtime().toString('utf8'),{self,postMessage:m=>parentPort.postMessage(m)})
parentPort.on('message',data=>self.onmessage({data}))
