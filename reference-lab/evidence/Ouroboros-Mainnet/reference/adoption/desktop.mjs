// Wallet-owned companion service. Never export a broker, open(), a channel,
// prompt resolver or any caller selector to a web origin or an app worker.
const assert = (ok, why) => { if (!ok) throw new Error(why) }
const hex = /^[a-f0-9]{64}$/
const outpoint = /^[a-f0-9]{64}_(?:0|[1-9][0-9]{0,9})$/
const validOutpoint = x => typeof x === 'string' && outpoint.test(x) && Number(x.slice(65)) < 0xffffffff
const minutes = 5
const lifetime = minutes * 60_000

// clock() returns monotone elapsed milliseconds. Count machine suspend too.
function elapsed() {
  const wall = Date.now(), start = performance.now()
  let last = 0
  return () => (last = Math.max(last, Date.now() - wall, performance.now() - start))
}

function checkImage(r, network) {
  assert(r && Object.isFrozen(r) && validOutpoint(r.origin) && validOutpoint(r.release), 'bad release')
  assert(['digest', 'aggregate', 'runtimeHash'].every(k => typeof r[k] === 'string' && hex.test(r[k])), 'bad commitment')
  const expected = ['ouroboros-2', network, r.origin, r.release, r.digest, 'dial-1', r.runtimeHash].join(':')
  assert(expected === r.subject && ['getNetwork', 'getHeight'].includes(r.cap), 'unsupported caller')
}

// current() MUST check verifier-issued object identity AND current chain state.
// epoch() is an opaque reference scoped to one ready account / network / policy.
// The controller calls reset() on every wallet or chain lifecycle invalidation.
export function desktopBroker({ current, epoch, prompt, read, clock = elapsed(), rehearsal = false }) {
  const network = rehearsal === true ? 'rehearsal' : 'bsv-main'
  const grants = new Map(), live = new Set()
  let active = null
  function reset() {
    grants.clear()
    active = null
    for (const ch of [...live]) ch.close()
  }
  function refresh() {
    let next
    try { next = epoch() } catch { reset(); throw Error('wallet unavailable') }
    if (next !== active) reset()
    active = next && typeof next === 'object' ? next : null
    for (const [subject, grant] of grants) {
      if (clock() >= grant.until) grants.delete(subject)
    }
    return active
  }
  function revoke(subject) {
    grants.delete(subject)
    for (const ch of [...live]) if (ch.subject === subject) ch.close()
  }
  function trusted(image) {
    let ok = false
    try { ok = current(image) === true } catch { /* unknown evidence is denied */ }
    if (!ok) reset()
    assert(ok, 'unverified or stale proof')
  }
  function list() {
    refresh()
    for (const grant of grants.values()) trusted(grant.image)
    return [...grants.values()].map(({info, until}) => ({...info, remainingMs:Math.max(0,until-clock())}))
  }
  function open(image) {
    const wallet = refresh()
    assert(wallet, 'wallet unavailable')
    trusted(image)
    checkImage(image, network)
    assert(live.size < 32, 'channel limit')
    const {subject, origin, release, digest, aggregate, runtimeHash, cap:method} = image
    const info = Object.freeze({subject, origin, release, digest, aggregate, runtimeHash, method, minutes})
    const sid = crypto.randomUUID()
    const abort = new AbortController()
    let seq = 0, busy = false
    const channel = {subject, close() { live.delete(channel); abort.abort() }}
    live.add(channel)
    function check() {
      assert(refresh() === wallet && live.has(channel), 'closed session')
      trusted(image)
    }
    async function request(m) {
      try {
        check()
        assert(!busy, 'busy')
        assert(m && Object.getPrototypeOf(m) === Object.prototype &&
          Object.keys(m).sort().join(',') === 'method,seq,sid,v' && m.v === 1, 'malformed')
        assert(m.sid === sid && Number.isSafeInteger(m.seq) && m.seq === seq+1, 'replay or wrong session')
        assert(m.method === method, 'outside scope')
        busy = true
        seq++
        let token = grants.get(subject)
        if (!token) {
          const detail = Object.freeze({...info, requestID:crypto.randomUUID()})
          const choice = await prompt(detail, abort.signal)
          check() // no time limit on an active user's consent decision
          assert(choice === 'once' || choice === 'session', 'denied')
          if (choice === 'session') {
            assert(grants.size < 128, 'grant limit')
            token = {image, info, until: clock()+lifetime}
            grants.set(subject, token)
          }
        }
        if (token) assert(token.info.method === method, 'grant mismatch')
        // Only two direct, read-only public metadata projections are in scope.
        // No raw wallet, admin identity, originator, or app arguments cross this seam.
        const raw = await read(method)
        check()
        if (token) assert(grants.get(subject) === token, 'expired or revoked')
        let result
        if (method === 'getNetwork') {
          assert(raw.network === 'mainnet' || (network === 'rehearsal' && raw.network === 'testnet'), 'network mismatch')
          result = {network:raw.network}
        } else {
          assert(Number.isSafeInteger(raw.height) && raw.height > 0, 'invalid height')
          result = {height:raw.height}
        }
        return {v:1, sid, seq, result}
      } catch (err) {
        // A failed capability exchange cannot leave an active cached grant.
        // A late completion on a closed handle must not cancel a new session.
        if (live.has(channel)) revoke(subject)
        throw err
      } finally { busy = false }
    }
    return Object.freeze({sid, request, close:channel.close})
  }
  return Object.freeze({open, grants:list, revoke, reset})
}
