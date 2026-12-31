# Ouroboros — BSV Desktop reference demo

Companion to [draft BRC proposal #421](https://github.com/bsv-blockchain/BRCs/pull/421). This branch targets BSV Desktop v3.3.1, commit `32e4c1f5969b427c44ce2274f4c4656ab080b1bd`.

**Historical mainnet proof, disposable mock wallet only.** The reference panel is added to the actual AppsHub, but the standard wallet defaults to its original behavior. The isolated Electron entry uses no production wallet, seed, signing, balance or funds. No live BRC-100 payments, permissions, arbitrary app execution or production security claim is made.

## Reproduce

Use Node 24 and a desktop with Electron sandbox and display support. From the repository root:

```sh
npm ci --ignore-scripts --no-audit --no-fund
node node_modules/electron/install.js
node reference-lab/evidence/verify-public.mjs
node_modules/.bin/vite build --config reference-lab/vite.config.mjs
node_modules/.bin/tsc --noEmit
node --test reference-lab/controller.test.mjs
node_modules/electron/dist/electron reference-lab/main.mjs --smoke
node_modules/electron/dist/electron reference-lab/main.mjs
```

The public historical chain snapshot is deliberately stale for live admission; its full header chain and proof packets are verified locally. See [demo script](DEMO-SCRIPT.md): approve Beacon A for five minutes, then Beacon B should need no additional prompt; Cadence B requires its own consent. Swapped and tampered payloads must be rejected. Revocation requires fresh consent. Mock ownership and payment are explicitly fictional.

The remaining production gates are fresh independently verified chain data, persistent and scoped grants, trusted user consent, general app execution isolation, real wallet interfaces, and actual proof-of-ownership / payment. No wallet installation replacement is required.

The public header chain checksum is `6bb85b09195bf960dd5d8ae77e6a4681cb27e9679bde2f49c2c7c6685ad7dade`. The included data contains only the two previously published test apps, their public proof packets, public block headers and reference verifier.
