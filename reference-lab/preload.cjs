const {contextBridge,ipcRenderer}=require('electron')
const names=['info','start','requestMock','decide','revoke','reset']
contextBridge.exposeInMainWorld('ouroborosReference',Object.freeze(Object.fromEntries(names.map(n=>[n,(a)=>ipcRenderer.invoke('ouroboros-reference:'+n,a)]))))
