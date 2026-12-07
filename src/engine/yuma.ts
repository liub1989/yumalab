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
export const matrix = (m: number, n: number): Matrix => Array.from({ length: m }, () => zeros(n))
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
  const target = kappa * sum(stakes)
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

function columnsNormalized(values: Matrix) {
  const totals = zeros(values[0].length)
  for (const row of values) for (let j = 0; j < totals.length; j++) totals[j] += row[j]
  return values.map((row) => row.map((v, j) => (totals[j] ? v / totals[j] : 0)))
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
  const s = normalize(stake),
    w = weights.map(normalize)
  const threshold = zeros(n).map((_, j) =>
    consensusThreshold(
      w.map((row) => row[j]),
      stake,
      c.kappa,
    ),
  )
  const clipped = w.map((row) => row.map((v, j) => Math.min(v, threshold[j])))
  const prerank = zeros(n),
    rank = zeros(n)
  for (let i = 0; i < m; i++)
    for (let j = 0; j < n; j++) {
      prerank[j] += s[i] * w[i][j]
      rank[j] += s[i] * clipped[i][j]
    }
  const trust = rank.map((r, j) => (prerank[j] ? r / prerank[j] : 0))
  const consensus = trust.map((t) => sigmoid(10 * (t - c.kappa)))
  const incentive = allocation(rank)
  const delta = columnsNormalized(clipped.map((row, i) => row.map((v) => v * s[i])))
  const prior = previous ?? matrix(m, n)
  const alpha = matrix(m, n)
  const next = clipped.map((row, i) =>
    row.map((weight, j) => {
      const old = reset.includes(j) ? 0 : prior[i][j]
      const a = c.liquid_alpha_enabled
        ? liquidAlpha(weight, old, threshold[j], c)
        : 1 - c.bonds_moving_avg / 1e6
      alpha[i][j] = a
      return (1 - a) * old + a * (c.liquid_alpha_enabled ? weight : delta[i][j])
    }),
  )
  // Yuma3 stores raw EMA weights. The stake factor is applied after column normalization.
  const bonds = columnsNormalized(next)
  const validatorTrust = clipped.map(sum)
  const validatorBondShare = bonds.map((row) => sum(row.map((v, j) => v * incentive[j])))
  const dividends = allocation(
    validatorBondShare.map((v, i) => v * (c.liquid_alpha_enabled ? s[i] : 1)),
    s,
  )
  const minerEmission = incentive.map((x) => c.epoch_emission * 0.41 * x)
  const validatorEmission = dividends.map((x) => c.epoch_emission * 0.41 * x)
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
    state: c.liquid_alpha_enabled ? next : bonds,
    validatorTrust,
    validatorBondShare,
    dividends,
    minerEmission,
    validatorEmission,
    ownerEmission: c.epoch_emission * 0.18,
  }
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
