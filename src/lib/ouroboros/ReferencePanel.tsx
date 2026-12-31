// This context is absent in the normal wallet. Only the disposable reference
// entry point supplies it. No app URL, remote frame or HTTP origin can activate it.
import { createContext, useContext, useEffect, useState } from 'react'
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, Paper, Stack, Typography } from '@mui/material'
type MockApi = {
  info:()=>Promise<any>; start:(a:any)=>Promise<any>; requestMock:(a:any)=>Promise<any>;
  decide:(a:any)=>Promise<any>; revoke:(a:any)=>Promise<any>; reset:()=>Promise<any>
}
export const OuroborosReferenceContext=createContext<MockApi|null>(null)
export function OuroborosReferencePanel(){
  const api=useContext(OuroborosReferenceContext)
  const [s,setS]=useState<any>(null),[error,setError]=useState('')
  useEffect(()=>{
    if(!api)return
    let active=true, busy=false
    const read=async()=>{if(busy)return;busy=true;try{const x=await api.info();if(active)setS(x)}catch(e){if(active)setError(String(e))}finally{busy=false}}
    void read();const timer=setInterval(read,150)
    return ()=>{active=false;clearInterval(timer)}
  },[api])
  if(!api)return null
  const invoke=async (fn:()=>Promise<any>)=>{try{setError('');await fn();setS(await api.info())}catch(e){setError(String(e))}}
  const pending=s?.pending
  return <Paper sx={{p:3,mb:3}}>
    <Typography variant="h5">Ouroboros · immutable OneSat app identity</Typography>
    <Alert severity="warning">Historical mainnet proof + disposable mock wallet. No live wallet, keys, signatures, payments or grants.</Alert>
    <Typography data-testid="chain">{s?.height ? `Verified snapshot block ${s.height} · ${s.observedUTC}`:'Checking archived chain…'}</Typography>
    {error&&<Alert severity="error">{error}</Alert>}
    {(['beacon','cadence'] as const).map(name=><Stack direction="row" flexWrap="wrap" gap={1} key={name} sx={{my:1}}>
      <Typography>{name}</Typography>
      {['A','B','archive','swapped','tampered'].map(route=><Button key={route} data-testid={`${name}-${route}`} disabled={!s||!!s.active||!!pending} onClick={()=>void invoke(()=>api.start({name,route}))}>{route}</Button>)}
      <Button data-testid={`${name}-revoke`} onClick={()=>void invoke(()=>api.revoke({name}))}>Revoke</Button>
      {['ownership','payment'].map(operation=><Button key={operation} data-testid={`${name}-${operation}`} disabled={!s||!!s.active||!!pending} onClick={()=>void invoke(()=>api.requestMock({name,route:'archive',operation}))}>Mock {operation}</Button>)}
    </Stack>)}
    <Button data-testid="reset" onClick={()=>void invoke(()=>api.reset())}>Reset session</Button>
    <Typography data-testid="balance">Mock balance: {s?.mockBalance??'—'} sats</Typography>
    <Typography data-testid="grants">Scoped read grants: {s?.grants.length??'—'}</Typography>
    <Typography component="pre" data-testid="result" sx={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12}}>{JSON.stringify(s?.last??null,null,2)}</Typography>
    <Dialog open={!!pending} onClose={()=>{if(pending)void invoke(()=>api.decide({requestID:pending.requestID,choice:'deny'}))}}>
      <DialogTitle>{pending?.kind==='read'?'Allow verified app read?':'Simulate ticket operation?'}</DialogTitle>
      <DialogContent><Typography data-testid="prompt-subject" sx={{overflowWrap:'anywhere'}}>{pending?.release}</Typography>
        <Typography>{pending?.method??pending?.operation}</Typography>
        <Typography data-testid="prompt-request" variant="caption">{pending?.requestID}</Typography>
        <Typography>{pending?.kind==='read'?'Read metadata only. Zero cost.':'Separate mock only, not a capability of the published dial programs.'}</Typography>
        {pending?.kind==='ticket-mock'&&<Typography>{pending.amount} mock sats · challenge {pending.challenge}</Typography>}
      </DialogContent>
      <DialogActions>
        {['deny','once',...(pending?.kind==='read'?['session']:[])].map(choice=><Button data-testid={`choice-${choice}`} key={choice} onClick={()=>void invoke(()=>api.decide({requestID:pending.requestID,choice}))}>{choice==='session'?'5 minutes':choice}</Button>)}
      </DialogActions>
    </Dialog>
  </Paper>
}
