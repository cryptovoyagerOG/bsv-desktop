// Separate Electron entry point. Never imports upstream main.ts, storage,
// wallet onboarding, keyring, monitor, HTTP bridge, or production profile.
import {app,BrowserWindow,ipcMain} from 'electron'
import {mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join,resolve,sep} from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {createReferenceController,allowedSender} from './controller.mjs'
const dir=mkdtempSync(join(tmpdir(),'ouroboros-wallet-reference-'))
app.setPath('userData',dir)
app.setPath('sessionData',dir)
const local=p=>fileURLToPath(new URL(p,import.meta.url))
const dist=resolve(local('./dist')), expectedURL=pathToFileURL(join(dist,'index.html')).href
const test=process.argv.includes('--smoke')
console.log('reference entry',dir,process.versions.electron)
const controller=createReferenceController()
console.log('archive validated, ready?',app.isReady())
app.whenReady().then(async()=>{
console.log('Electron ready')
const win=new BrowserWindow({show:!test,width:1100,height:850,
  webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false,webSecurity:true,
    partition:'ouroboros-reference-'+process.pid,preload:local('./preload.cjs')}})
const wc=win.webContents
wc.on('console-message',(_event,details)=>console.log('renderer',details.message??details))
wc.on('did-fail-load',(_event,code,desc,url)=>console.error('load failure',code,desc,url))
const network=wc.session
network.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
network.setPermissionCheckHandler(()=>false)
network.webRequest.onBeforeRequest((details,cb)=>{
  try{const u=new URL(details.url);const p=fileURLToPath(u)
    cb({cancel:u.protocol!=='file:'||!resolve(p).startsWith(dist+sep)})
  }catch{cb({cancel:true})}
})
wc.setWindowOpenHandler(()=>({action:'deny'}))
wc.on('will-navigate',e=>e.preventDefault())
wc.on('will-frame-navigate',e=>e.preventDefault())
wc.on('will-attach-webview',e=>e.preventDefault())
for(const name of ['info','start','requestMock','decide','revoke','reset']){
  ipcMain.handle('ouroboros-reference:'+name,(event,args)=>{
    if(!allowedSender(event,wc,expectedURL))throw Error('untrusted sender/frame/navigation')
    if(['info','reset'].includes(name)&&args!==undefined)throw Error('unexpected args')
    return controller[name](args)
  })
}
wc.on('render-process-gone',()=>{controller.reset();app.exit(1)})
win.on('closed',()=>{controller.reset();app.quit()})
console.log('loading',expectedURL)
await win.loadURL(expectedURL)
console.log('loaded')
if(test){
  try{const {smoke}=await import('./smoke.mjs');await smoke(wc,controller);controller.reset();app.exit(0)}
  catch(e){console.error(e);controller.reset();app.exit(1)}
}

}).catch(e=>{console.error(e);controller.reset();app.exit(1)})
