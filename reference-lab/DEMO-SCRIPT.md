# 60-second demonstration (mock wallet)

- 0–8 s: title "Ouroboros: wallet permission follows the verified OneSat, not the gateway." Show historical-mainnet/mock-wallet banner. Two genuinely confirmed app identities.
- 8–20 s: click Beacon A. Show verified outpoint, method and the five-minute option. Approve five minutes; show value 42 and one scoped grant.
- 20–30 s: click Beacon B. Same verified release, same value 42, no new prompt. Click archive: same result. These are independent archived delivery packets; separate loopback recovery evidence is included.
- 30–42 s: click Cadence B. Distinct release prompts separately; choose once, show value 8. No inherited Beacon grant.
- 42–52 s: try Beacon swapped/tampered. The verifier refuses, before consent. Click revoke and Beacon B; fresh consent required.
- 52–60 s: say "The app identity and inclusion are real; this wallet is a disposable permission simulation. Production consent, current-chain verification and real signatures/payments remain future integration." Show the BRC draft and exact pinned upstream revision.

Optional follow-up: tap mock ownership/payment; explicitly show separate approval and mock balance. This is not a real NFT ownership signature, ticket sale, or payment. No production wallet credentials or funds are used.
