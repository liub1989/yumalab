import { config, epoch, gini, nakamoto, normalize, sum, zeros, type Epoch, type Matrix } from './yuma.js'

export interface Snapshot {
  netuid: number
  block: number
  uids: number[]
  stake: number[]
  weights: Matrix
  incentive: number[]
  dividends: number[]
  trust: number[]
  consensus: number[]
  validator_permit?: boolean[]
}
function numeric(v: unknown, field: string) {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : v
  if (typeof n !== 'number' || !Number.isFinite(n) || n < 0 || n > Number.MAX_SAFE_INTEGER)
    throw Error('Invalid number in ' + field)
  return n
}
export function parseSnapshot(input: unknown): Snapshot {
  if (!input || typeof input !== 'object') throw Error('Expected a metagraph JSON object')
  const f = input as Record<string, unknown>
  if (!Array.isArray(f.uids) || !f.uids.length || f.uids.length > 1024) throw Error('Expected 1–1024 UIDs')
  const n = f.uids.length
  function vector(key: string) {
    const values = f[key]
    if (!Array.isArray(values) || values.length !== n) throw Error('Length mismatch in ' + key)
    return values.map((v) => numeric(v, key))
  }
  const uids = vector('uids'),
    index = new Map(uids.map((uid, i) => [uid, i]))
  const netuid = numeric(f.netuid, 'netuid'),
    block = numeric(f.block, 'block')
  if (![...uids, netuid, block].every(Number.isSafeInteger) || index.size !== n)
    throw Error('Expected unique integer UIDs and integer netuid/block')
  if (!Array.isArray(f.weights) || f.weights.length !== n) throw Error('Expected one weight row per UID')
  const weights = f.weights.map((row: unknown) => {
    if (!Array.isArray(row)) throw Error('Invalid weight row')
    if (!row.length) return zeros(n)
    if (!Array.isArray(row[0])) {
      if (row.length !== n) throw Error('Dense weight row length mismatch')
      return row.map((v) => numeric(v, 'weights'))
    }
    const dense = zeros(n),
      seen = new Set<number>()
    for (const pair of row) {
      if (!Array.isArray(pair) || pair.length !== 2) throw Error('Invalid sparse weight pair')
      const j = index.get(numeric(pair[0], 'destination'))
      if (j === undefined || seen.has(j)) throw Error('Unknown or duplicate sparse destination UID')
      dense[j] = numeric(pair[1], 'weights')
      seen.add(j)
    }
    return dense
  })
  const permit = f.validator_permit
  if (
    permit !== undefined &&
    (!Array.isArray(permit) || permit.length !== n || !permit.every((x) => typeof x === 'boolean'))
  )
    throw Error('Invalid validator_permit')
  return {
    netuid,
    block,
    uids,
    stake: vector('stake'),
    weights,
    incentive: vector('incentive'),
    dividends: vector('dividends'),
    trust: vector('trust'),
    consensus: vector('consensus'),
    validator_permit: permit as boolean[] | undefined,
  }
}
export function analyzeSnapshot(s: Snapshot, injectedShare = 0.15) {
  if (!Number.isFinite(injectedShare) || injectedShare <= 0 || injectedShare >= 1)
    throw Error('Copier stake share must be between 0 and 1')
  const total = sum(s.stake),
    shares = normalize(s.stake)
  const holders = s.uids
    .map((uid, i) => ({ uid, stake: s.stake[i], share: shares[i] }))
    .sort((a, b) => b.stake - a.stake)
  const validators = s.uids.flatMap((_, i) =>
    (s.validator_permit?.[i] ?? sum(s.weights[i]) > 0) && s.stake[i] > 0 ? [i] : [],
  )
  const targets = s.uids.flatMap((_, j) => (validators.some((i) => s.weights[i][j] > 0) ? [j] : []))
  const stake = validators.map((i) => s.stake[i])
  const original = validators.map((i) => normalize(targets.map((j) => s.weights[i][j])))
  const rounds = 16
  let injection: {
    attack: number
    defended: number
    referenceStake: number
    shockedUid: number
    rounds: number
    injectedShare: number
  } | null = null
  if (targets.length && stake.length) {
    // A controlled change of task mix lets stale evaluations be tested from one observed block.
    const avg = (rows: Matrix) => normalize(targets.map((_, j) => sum(rows.map((r, i) => r[j] * stake[i]))))
    const starting = avg(original)
    const pivot = starting.indexOf(Math.min(...starting))
    const rowHistory: number[][] = []
    const injectionStake = (sum(stake) * injectedShare) / (1 - injectedShare)
    const enlarged = [...stake, injectionStake]
    let classic: Epoch | undefined,
      liquid: Epoch | undefined,
      attack = 0,
      defended = 0
    const attackConfig = config({ liquid_alpha_enabled: false, commit_reveal_lag: 0 }),
      defenseConfig = config()
    for (let t = 0; t < rounds; t++) {
      const rows = original.map((row) =>
        t < 6 ? row : normalize(row.map((x, j) => x + (j === pivot ? 0.8 : 0))),
      )
      rowHistory.push(avg(rows))
      classic = epoch(
        { stake: enlarged, weights: [...rows, rowHistory[t - 1] ?? starting], previous: classic?.state },
        attackConfig,
      )
      liquid = epoch(
        {
          stake: enlarged,
          weights: [...rows, rowHistory[t - 1 - defenseConfig.commit_reveal_lag] ?? starting],
          previous: liquid?.state,
        },
        defenseConfig,
      )
      attack += classic.dividends.at(-1)!
      defended += liquid.dividends.at(-1)!
    }
    injection = {
      attack: attack / rounds,
      defended: defended / rounds,
      referenceStake: injectionStake,
      shockedUid: s.uids[targets[pivot]],
      rounds,
      injectedShare,
    }
  }
  const top = holders[0].share,
    nc = nakamoto(s.stake)
  const recommendations = [
    ...(injection
      ? [
          'Trial liquid_alpha_enabled=true and commit_reveal_lag=3. Compare the injected validator’s dividend share with its ' +
            (injectedShare * 100).toFixed(0) +
            '% stake share.',
        ]
      : ['Supply positive validator stake and a nonzero outgoing weight row to run the copier experiment.']),
    nc <= 2 && total
      ? 'Review validator delegation before increasing κ. At most two UIDs hold a strict stake majority.'
      : 'Start with kappa=0.50 and compare minority clipping before raising the support requirement.',
  ]
  return {
    netuid: s.netuid,
    block: s.block,
    uidCount: s.uids.length,
    validatorCount: validators.length,
    totalStake: total,
    nakamoto: nc,
    gini: gini(s.stake),
    topShare: top,
    topThreeShare: sum(holders.slice(0, 3).map((h) => h.share)),
    holders,
    validators,
    targets,
    injection,
    recommendations,
  }
}
