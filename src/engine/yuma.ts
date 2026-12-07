import { sigmoid } from './numeric.js'

export interface Config {
  kappa: number
  bonds_moving_avg: number
  liquid_alpha_enabled: boolean
  alpha_low: number
  alpha_high: number
  alpha_sigmoid_steepness: number
  commit_reveal_lag: number
  tempo: number
  epochs: number
  seed: number
  epoch_emission: number
}

export const defaults: Config = {
  kappa: 0.5,
  bonds_moving_avg: 900000,
  liquid_alpha_enabled: true,
  alpha_low: 0.7,
  alpha_high: 0.9,
  alpha_sigmoid_steepness: 1000,
  commit_reveal_lag: 3,
  tempo: 360,
  epochs: 60,
  seed: 52,
  epoch_emission: 100,
}

export function config(input: unknown = {}): Config {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw Error('Expected a subnet parameter mapping')
  const fields = { ...input } as Record<string, unknown>
  if ('commit_reveal_weights_interval' in fields) {
    if ('commit_reveal_lag' in fields) throw Error('Use one commit-reveal interval field')
    fields.commit_reveal_lag = fields.commit_reveal_weights_interval
    delete fields.commit_reveal_weights_interval
  }
  for (const key of Object.keys(fields))
    if (!Object.hasOwn(defaults, key)) throw Error('Unknown subnet field: ' + key)
  const c = { ...defaults, ...fields } as Config
  const limits = {
    kappa: [0.05, 0.95],
    bonds_moving_avg: [0, 1e6],
    alpha_low: [0, 1],
    alpha_high: [0, 1],
    alpha_sigmoid_steepness: [0, 65535],
    commit_reveal_lag: [0, 120],
    epochs: [1, 600],
    seed: [0, 4294967295],
    tempo: [1, 65535],
    epoch_emission: [0, 1e6],
  }
  for (const [key, [low, high]] of Object.entries(limits)) {
    const value = c[key as keyof typeof limits]
    if (!Number.isFinite(value) || value < low || value > high)
      throw Error(key + ' outside [' + low + ', ' + high + ']')
  }
  for (const value of [c.bonds_moving_avg, c.commit_reveal_lag, c.epochs, c.seed, c.tempo]) {
    if (!Number.isInteger(value)) throw Error('Epochs, lag, moving average, seed and tempo must be integers')
  }
  if (typeof c.liquid_alpha_enabled !== 'boolean' || c.alpha_low > c.alpha_high)
    throw Error('Invalid Liquid Alpha settings')
  return c
}

export type Matrix = number[][]
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0)
export const zeros = (n: number): number[] => Array(n).fill(0)
export function matrix(m: number, n: number): Matrix {
  const rows = new Array<number[]>(m)
  for (let i = 0; i < m; i++) rows[i] = zeros(n)
  return rows
}
export function normalize(xs: number[]) {
  const total = sum(xs)
  return total ? xs.map((x) => x / total) : zeros(xs.length)
}
function allocation(xs: number[], fallback?: number[]) {
  if (sum(xs) > 0) return normalize(xs)
  if (fallback && sum(fallback) > 0) return normalize(fallback)
  return xs.map(() => 1 / xs.length)
}

// Greatest submitted weight supported by at least kappa of positive stake.
export function consensusThreshold(weights: number[], stakes: number[], kappa: number) {
  const order = weights
    .map((_, i) => i)
    .filter((i) => stakes[i] > 0)
    .sort((a, b) => weights[b] - weights[a])
  return supportedWeight(weights, stakes, order, kappa * sum(stakes))
}
function supportedWeight(weights: number[], stakes: number[], order: number[], target: number) {
  let support = 0
  for (const i of order) {
    support += stakes[i]
    if (support >= target) return weights[i]
  }
  return 0
}
export function liquidAlpha(weight: number, previous: number, threshold: number, c: Config) {
  const difference = weight >= previous ? Math.max(0, weight - threshold) : previous - weight
  const value =
    c.alpha_low +
    (c.alpha_high - c.alpha_low) * sigmoid((c.alpha_sigmoid_steepness / 100) * (difference - 0.5))
  return Math.max(c.alpha_low, Math.min(c.alpha_high, value))
}

export interface EpochInput {
  stake: number[]
  weights: Matrix
  previous?: Matrix
  reset?: number[]
}
export function epoch({ stake, weights, previous, reset = [] }: EpochInput, c: Config) {
  const m = stake.length,
    n = weights[0]?.length
  if (
    !m ||
    !n ||
    weights.length !== m ||
    !stake.every(validMass) ||
    !weights.every((row) => row.length === n && row.every(validMass))
  ) {
    throw Error('Expected a finite non-negative, rectangular validator × miner matrix and matching stakes')
  }
  if (
    previous &&
    (previous.length !== m || !previous.every((row) => row.length === n && row.every(validMass)))
  )
    throw Error('Invalid prior bonds')
  const prepared = prepareWeights(stake, weights)
  const scores = scoreEpoch(prepared, c.kappa)
  const { clipped, threshold, rank, incentive, delta } = scores
  const alpha = matrix(m, n)
  const { state, bonds, validatorBondShare, dividends } = advanceBonds(scores, c, previous, reset, alpha)
  const s = prepared.stake,
    w = prepared.weights
  const prerank = zeros(n)
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) prerank[j] += s[i] * w[i][j]
  const trust = rank.map((r, j) => (prerank[j] ? r / prerank[j] : 0))
  const consensus = trust.map((t) => sigmoid(10 * (t - c.kappa)))
  const validatorTrust = clipped.map(sum)
  // Keep reference scores zero when no weight survives. The scenario budget has
  // separately defined fallback recipients so its two pools remain conserved.
  const minerPool = sum(incentive) ? incentive : allocation(rank)
  const validatorPool = sum(dividends) ? dividends : allocation(dividends, s)
  const minerEmission = minerPool.map((x) => c.epoch_emission * 0.41 * x)
  const validatorEmission = validatorPool.map((x) => c.epoch_emission * 0.41 * x)
  return {
    stake: s,
    weights: w,
    threshold,
    clipped,
    prerank,
    rank,
    trust,
    consensus,
    incentive,
    delta,
    alpha,
    bonds,
    state,
    validatorTrust,
    validatorBondShare,
    dividends,
    minerEmission,
    validatorEmission,
    ownerEmission: c.epoch_emission * 0.18,
  }
}
// A lag fixes the submitted observations. Reuse their order when sweeping κ.
export function prepareWeights(rawStake: number[], rawWeights: Matrix) {
  const weights = rawWeights.map(normalize)
  const active = rawStake.flatMap((s, i) => (s > 0 ? [i] : []))
  const columns = weights[0].map((_, j) => {
    const values = weights.map((row) => row[j])
    const order = [...active].sort((a, b) => values[b] - values[a])
    return { values, order }
  })
  return { stake: normalize(rawStake), rawStake, total: sum(rawStake), weights, columns }
}

export function scoreEpoch(
  frame: ReturnType<typeof prepareWeights>,
  kappa: number,
  reuse?: { clipped: Matrix; delta: Matrix },
) {
  const { stake, weights } = frame
  const m = stake.length,
    n = frame.columns.length
  const threshold = frame.columns.map(({ values, order }) =>
    supportedWeight(values, frame.rawStake, order, kappa * frame.total),
  )
  const clipped = reuse?.clipped ?? matrix(m, n),
    delta = reuse?.delta ?? matrix(m, n),
    rank = zeros(n)
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      clipped[i][j] = Math.min(weights[i][j], threshold[j])
      delta[i][j] = stake[i] * clipped[i][j]
      rank[j] += delta[i][j]
    }
  }
  for (let i = 0; i < m; i++) for (let j = 0; j < n; j++) if (rank[j]) delta[i][j] /= rank[j]
  return { stake, threshold, clipped, delta, rank, incentive: normalize(rank) }
}

// Passing the prior result lets a fixed-size replay overwrite its matrices for the next epoch.
// Passing only the prior state keeps it intact for callers that retain epoch history.
export function advanceBonds(
  scores: ReturnType<typeof scoreEpoch>,
  c: Config,
  prior?: Matrix | { state: Matrix; bonds: Matrix },
  reset: number[] = [],
  alpha?: Matrix,
) {
  const reuse = Array.isArray(prior) ? undefined : prior
  const previous = Array.isArray(prior) ? prior : prior?.state
  const { clipped, threshold, delta, stake, incentive } = scores
  const m = stake.length,
    n = threshold.length
  const next = reuse?.state ?? matrix(m, n),
    columnTotals = zeros(n)
  // Full clipping makes every buy gap zero.
  const baseAlpha = c.liquid_alpha_enabled ? liquidAlpha(0, 0, 0, c) : 1 - c.bonds_moving_avg / 1e6
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      const weight = clipped[i][j]
      const old = reset.length && reset.includes(j) ? 0 : (previous?.[i][j] ?? 0)
      if (!alpha && weight === 0 && old === 0) {
        next[i][j] = 0
        continue
      }
      const a = c.liquid_alpha_enabled && old > weight ? liquidAlpha(weight, old, threshold[j], c) : baseAlpha
      if (alpha) alpha[i][j] = a
      next[i][j] = (1 - a) * old + a * (c.liquid_alpha_enabled ? weight : delta[i][j])
      columnTotals[j] += next[i][j]
    }
  }
  let bonds = next
  if (c.liquid_alpha_enabled) bonds = reuse && reuse.bonds !== next ? reuse.bonds : matrix(m, n)
  const validatorBondShare = zeros(m)
  for (let i = 0; i < m; i++) {
    for (let j = 0; j < n; j++) {
      bonds[i][j] = columnTotals[j] ? next[i][j] / columnTotals[j] : 0
      validatorBondShare[i] += bonds[i][j] * incentive[j]
    }
  }
  const dividends = normalize(validatorBondShare.map((v, i) => v * (c.liquid_alpha_enabled ? stake[i] : 1)))
  return { dividends, bonds, state: next, validatorBondShare }
}
export type Epoch = ReturnType<typeof epoch>
function validMass(x: number) {
  return Number.isFinite(x) && x >= 0 && x <= Number.MAX_SAFE_INTEGER
}

export function gini(xs: number[]) {
  const sorted = [...xs].sort((a, b) => a - b),
    total = sum(sorted)
  return total ? sum(sorted.map((x, i) => (2 * i + 1 - xs.length) * x)) / (xs.length * total) : 0
}
export function nakamoto(xs: number[]) {
  const total = sum(xs)
  if (!total) return 0
  let held = 0
  const sorted = [...xs].sort((a, b) => b - a)
  for (let i = 0; i < xs.length; i++) {
    held += sorted[i]
    if (held > total / 2) return i + 1
  }
  return sorted.length
}
