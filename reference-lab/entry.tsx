import React from 'react'
import {createRoot} from 'react-dom/client'
import {MemoryRouter} from 'react-router-dom'
import {CssBaseline,ThemeProvider,createTheme} from '@mui/material'
import AppsHub from '../src/lib/pages/Dashboard/AppsHub'
import {OuroborosReferenceContext} from '../src/lib/ouroboros/ReferencePanel'
const api=(window as any).ouroborosReference
if(!api)throw Error('No disposable reference host')
createRoot(document.getElementById('root')!).render(
  <MemoryRouter><ThemeProvider theme={createTheme()}><CssBaseline />
  <OuroborosReferenceContext.Provider value={api}><main style={{padding:20}}><AppsHub /></main></OuroborosReferenceContext.Provider>
  </ThemeProvider></MemoryRouter>
)
