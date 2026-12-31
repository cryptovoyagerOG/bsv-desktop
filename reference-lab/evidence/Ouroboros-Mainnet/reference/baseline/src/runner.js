// Fixed, trusted worker wrapper. No dynamic JS, imports, URL loads or transferable ports.
// The only app code is the verified WebAssembly instance.
let app,sid,dial,method,seq=0,waiting=false
self.onmessage=({data:m})=>{
  if(!app) {
    if(m.kind!=='boot')throw Error('boot')
    const bytes=Uint8Array.from(m.code.match(/../g),h=>parseInt(h,16))
    const mod=new WebAssembly.Module(bytes)
    if(WebAssembly.Module.imports(mod).length)throw Error('imports')
    app=new WebAssembly.Instance(mod).exports
    sid=m.sid
    dial=m.dial
    postMessage({kind:'ready',sid})
    return
  }
  if(m.sid!==sid)throw Error('session')
  if(m.kind==='run' && !waiting) {
    method=({1:'getNetwork',2:'getHeight'})[app.ask()]??'unknown'
    waiting=true
    postMessage({v:1,sid,seq:++seq,method})
    return
  }
  if(!waiting || m.v!==1 || m.seq!==seq)throw Error('state')
  waiting=false
  const value=method==='getHeight'?m.result.height:Number(m.result.network==='testnet')
  postMessage({kind:'done',sid,seq,value:app.read(value,dial)})
}
