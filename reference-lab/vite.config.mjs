import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
import {fileURLToPath} from 'node:url'
const local=p=>fileURLToPath(new URL(p,import.meta.url))
export default defineConfig({root:local('./'),base:'./',plugins:[react()],
  resolve:{alias:[{find:/^\.\.\/\.\.\/WalletContext$/,replacement:local('./mock-context.tsx')},
    {find:'metanet-apps',replacement:local('./mock-catalog.ts')}]},
  build:{outDir:local('./dist'),emptyOutDir:true}})
