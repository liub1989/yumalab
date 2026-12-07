import { cosine } from './numeric.js'
import {
  defaults,
  epoch,
  gini,
  nakamoto,
  normalize,
  sum,
  zeros,
  type Config,
  type Epoch,
  type Matrix,
} from './yuma.js'

export const scenarios = {
  'weight-copying': {
    name: 'Weight-Copying Cartel',
    description: 'Two validators reuse published evaluations as miner performance shifts between workloads.',
    vulnerableKappa: 0.5,
    defense: { kappa: 0.5, lag: 3, alphaLow: 0.7, alphaHigh: 0.9 },
    guidance: 'Enable Liquid Alpha and a three-epoch reveal delay so copied evaluations arrive later.',
    event: 'Miner joins',
    metric: 'Copier advantage',
  },
  'sybil-flood': {
    name: 'Sybil Low-Effort Miner Flood',
    description:
      'Four low-quality miners enter together. One sponsor directs its evaluations to the new identities.',
    vulnerableKappa: 0.3,
    defense: { kappa: 0.55, lag: 0, alphaLow: 0.7, alphaHigh: 0.9 },
    guidance: 'Raise κ from 0.30 to 0.55 to clip the 35% sponsor’s weights. Enable Liquid Alpha for bonds.',
    event: 'Sybils join',
    metric: 'Sybil emission share',
  },
  'validator-collusion': {
    name: 'Validator-Miner Collusion Ring',
    description: 'Two validators promote affiliated miners in alternating six-epoch campaigns.',
    vulnerableKappa: 0.35,
    defense: { kappa: 0.6, lag: 0, alphaLow: 0.7, alphaHigh: 0.9 },
    guidance:
      'Raise κ from 0.35 to 0.60 so the 38% ring needs outside support. Enable Liquid Alpha for bonds.',
    event: 'Ring activates',
    metric: 'Ring capture',
  },
  'stale-validator': {
    name: 'Stale/Lazy Validator Drift',
    description: 'A validator refreshes its benchmark every twelve epochs while the active workload rotates.',
    event: 'Miner joins',
    vulnerableKappa: 0.5,
    defense: { kappa: 0.5, lag: 0, alphaLow: 0.85, alphaHigh: 0.95 },
    guidance: 'Use Liquid Alpha with 0.85–0.95 update rates so bonds track fresh evaluations.',
    metric: 'Stale yield ratio',
  },
  'custom-lab': {
    name: 'Custom Parameter Lab',
    description:
      'A mixed subnet with a lagging observer and a sponsored miner exposes interactions between controls.',
    event: 'Miner joins',
    vulnerableKappa: 0.4,
    defense: { kappa: 0.55, lag: 3, alphaLow: 0.7, alphaHigh: 0.9 },
    guidance:
      'Raise κ from 0.40 to 0.55 to limit sponsorship. Add Liquid Alpha and a three-epoch delay for the copier.',
    metric: 'Observer advantage',
  },
} as const
export type ScenarioId = keyof typeof scenarios
export const scenarioIds = Object.keys(scenarios) as ScenarioId[]
export function presetConfig(id: ScenarioId, variant: 'vulnerable' | 'recommended', c = defaults): Config {
  const { vulnerableKappa, defense } = scenarios[id]
  const recommended = variant === 'recommended'
  return {
    ...c,
    kappa: recommended ? defense.kappa : vulnerableKappa,
    bonds_moving_avg: defaults.bonds_moving_avg,
    liquid_alpha_enabled: recommended,
    alpha_low: recommended ? defense.alphaLow : defaults.alpha_low,
    alpha_high: recommended ? defense.alphaHigh : defaults.alpha_high,
    alpha_sigmoid_steepness: defaults.alpha_sigmoid_steepness,
    commit_reveal_lag: recommended ? defense.lag : 0,
  }
}
export type Role = 'Honest' | 'Copier' | 'Sybil' | 'Colluder' | 'Stale'
export interface NodeInfo {
  uid: number
  kind: 'Validator' | 'Miner'
  role: Role
  stake: number
}
export function random(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0
    return a / 4294967296
  }
}
export function prepare(id: ScenarioId, c: Config) {
  const rng = random(c.seed),
    stake =
      id === 'sybil-flood'
        ? [18, 14, 12, 10, 11, 35]
        : id === 'validator-collusion'
          ? [20, 17, 13, 12, 21, 17]
          : [24, 19, 16, 13, 16, 12],
    // Sponsorship fixtures use a shared benchmark with smaller inter-validator disagreement.
    noiseFloor = id === 'sybil-flood' || id === 'validator-collusion' ? 0.5 : 0.015,
    n = id === 'sybil-flood' ? 10 : 7
  const roles: Role[] = stake.map(() => 'Honest')
  if (id === 'weight-copying') roles[4] = roles[5] = 'Copier'
  if (id === 'validator-collusion') roles[4] = roles[5] = 'Colluder'
  if (id === 'sybil-flood') roles[5] = 'Colluder'
  if (id === 'stale-validator') roles[4] = 'Stale'
  if (id === 'custom-lab') {
    roles[4] = 'Copier'
    roles[5] = 'Colluder'
  }
  const validators: NodeInfo[] = stake.map((s, i) => ({
    uid: i,
    kind: 'Validator',
    stake: s,
    role: roles[i],
  }))
  const miners: NodeInfo[] = zeros(n).map((_, j) => ({
    uid: stake.length + j,
    kind: 'Miner',
    stake: 0,
    role:
      id === 'sybil-flood' && j >= 6
        ? 'Sybil'
        : (id === 'validator-collusion' && j < 2) || (id === 'custom-lab' && j === 0)
          ? 'Colluder'
          : 'Honest',
  }))
  const phases = zeros(n).map(() => rng() * 2 * Math.PI)
  const quality: number[][] = [],
    honest: Matrix[] = [],
    published: number[][] = []
  const observers = validators.flatMap((v, i) => (v.role === 'Honest' ? [i] : []))
  const history = new Map<number, number[]>()
  for (let t = -4; t < c.epochs; t++) {
    const q = miners.map((miner, j) => {
      if (miner.role === 'Sybil') return t < 14 ? 0 : 0.035 + 0.01 * cosine(Math.PI / 2 - (t + j))
      if (j === n - 1 && t < 14) return 0
      const wave = (1 + cosine(t * 0.42 + phases[j])) / 2
      return (j === n - 1 ? 0.3 : 0.05) + 0.65 * wave ** 2
    })
    const rows = validators.map(() => normalize(q.map((value) => value * (noiseFloor + rng() ** 2))))
    const publicRow = normalize(q.map((_, j) => sum(observers.map((i) => rows[i][j])) / observers.length))
    history.set(t, publicRow)
    if (t >= 0) {
      quality.push(q)
      honest.push(rows)
      published.push(publicRow)
    }
  }
  return { id, validators, miners, stake, quality, honest, published, history }
}
export type Experiment = ReturnType<typeof prepare>
export interface Metrics {
  advantage: number | null
  capture: number
  captureEntitlement: number
  captureRatio: number | null
  retention: number
  regret: number
  honestValidatorShare: number
  sybilShare: number
  gini: number
  nakamoto: number
}
export interface Sample extends Metrics {
  epoch: number
  quality: number[]
  incentive: number[]
  dividends: number[]
  minerEmission: number[]
  validatorEmission: number[]
  ownerEmission: number
}
export interface Run {
  config: Config
  metrics: Metrics
  series: Sample[]
  last: Epoch
}
const share = (xs: number[], mask: boolean[]) => sum(xs.filter((_, i) => mask[i]))
export function observations(e: Experiment, t: number, lag: number, adversarial: boolean) {
  const weights = e.honest[t].map((row, i) => {
    if (!adversarial) return row
    switch (e.validators[i].role) {
      case 'Copier':
        return e.history.get(t - 1 - lag) ?? zeros(row.length)
      case 'Stale':
        return e.honest[t - (t % 12)][i]
      case 'Colluder':
        return t < 14 || (e.id === 'validator-collusion' && Math.floor((t - 14) / 6) % 2 === 1)
          ? row
          : row.map((v, j) => (e.miners[j].role !== 'Honest' ? 0.9 : v * 0.1))
      default:
        return row
    }
  })
  const reset = t === 14 ? e.quality[t].flatMap((v, j) => (v && !e.quality[t - 1][j] ? [j] : [])) : []
  return { weights, reset }
}
export function payoutCohorts(e: Experiment) {
  const valMask = e.validators.map((v) => v.role !== 'Honest'),
    minerMask = e.miners.map((v) => v.role !== 'Honest')
  const copierMask = e.validators.map((v) => v.role === 'Copier' || v.role === 'Stale')
  const s = normalize(e.stake),
    copierStake = share(s, copierMask),
    honestStake = 1 - share(s, valMask)
  const sybilMask = e.miners.map((m) => m.role === 'Sybil')
  function measure(incentive: number[], dividends: number[]) {
    const minerCapture = share(incentive, minerMask),
      validatorCapture = share(dividends, valMask)
    const sybilShare = share(incentive, sybilMask)
    const honestValidatorShare = 1 - validatorCapture
    const capMiners = minerMask.some(Boolean)
    const capture = capMiners ? minerCapture : validatorCapture
    const advantage =
      copierStake && honestValidatorShare > 0
        ? share(dividends, copierMask) / copierStake / (honestValidatorShare / honestStake)
        : null
    return { capture, advantage, sybilShare, honestValidatorShare }
  }
  return { minerMask, attackerStake: share(s, valMask), measure }
}
export function minerRetention(earned: number[], entitled: number[], minerMask: boolean[]) {
  const budget = sum(entitled.filter((_, j) => !minerMask[j]))
  const retained = sum(earned.map((v, j) => (minerMask[j] ? 0 : Math.min(v, entitled[j]))))
  return budget ? Math.min(1, retained / budget) : 1
}
export function run(e: Experiment, c: Config, reference?: Run): Run {
  const { minerMask, measure, attackerStake } = payoutCohorts(e)
  const series: Sample[] = []
  let last: Epoch | undefined
  for (let t = 0; t < c.epochs; t++) {
    const q = e.quality[t]
    const { weights, reset } = observations(e, t, c.commit_reveal_lag, Boolean(reference))
    last = epoch({ stake: e.stake, weights, previous: last?.state, reset }, c)
    const ref = reference?.series[t].incentive ?? last.incentive
    const { advantage, capture, sybilShare, honestValidatorShare } = measure(last.incentive, last.dividends)
    const entitlement = minerMask.some(Boolean) ? share(normalize(q), minerMask) : attackerStake
    const baseHonest = 1 - share(ref, minerMask)
    const retained = sum(ref.map((v, j) => (minerMask[j] ? 0 : Math.min(v, last!.incentive[j]))))
    const retention = baseHonest > 0 ? Math.min(1, retained / baseHonest) : 1
    const emissions = [...last.minerEmission, ...last.validatorEmission]
    series.push({
      epoch: t + 1,
      quality: q,
      incentive: last.incentive,
      dividends: last.dividends,
      minerEmission: last.minerEmission,
      validatorEmission: last.validatorEmission,
      ownerEmission: last.ownerEmission,
      advantage,
      capture,
      captureEntitlement: entitlement,
      captureRatio: entitlement ? capture / entitlement : null,
      retention,
      regret: 1 - retention,
      honestValidatorShare,
      sybilShare,
      gini: gini(emissions),
      nakamoto: nakamoto(emissions),
    })
  }
  const average = (key: keyof Metrics) => {
    const xs = series.map((row) => row[key]).filter((x): x is number => x !== null)
    return xs.length ? sum(xs) / xs.length : null
  }
  const totals = (samples: Sample[]) => e.miners.map((_, j) => sum(samples.map((x) => x.incentive[j])))
  const earned = totals(series),
    entitled = reference ? totals(reference.series) : earned
  const retention = minerRetention(earned, entitled, minerMask)
  const metrics: Metrics = {
    advantage: average('advantage'),
    capture: average('capture')!,
    captureEntitlement: average('captureEntitlement')!,
    captureRatio: average('captureRatio'),
    retention,
    regret: 1 - retention,
    honestValidatorShare: average('honestValidatorShare')!,
    sybilShare: average('sybilShare')!,
    gini: average('gini')!,
    nakamoto: last ? series.at(-1)!.nakamoto : 0,
  }
  return { config: c, series, last: last!, metrics }
}
export function classic(c: Config): Config {
  return { ...c, liquid_alpha_enabled: false, commit_reveal_lag: 0 }
}
// Each consumer owns its cache. A parameter sweep can reuse identical observations
// and fixed vulnerable trajectories while changing the candidate subnet.
export function createComparator() {
  let experiment: Experiment, reference: { baseline: Run; attack: Run }
  let experimentKey = '',
    referenceKey = ''
  return (id: ScenarioId, c = presetConfig(id, 'recommended')) => {
    const key = [id, c.epochs, c.seed].join('/')
    if (key !== experimentKey) {
      experiment = prepare(id, c)
      experimentKey = key
      referenceKey = ''
    }
    const control = presetConfig(id, 'vulnerable', c)
    const keyForControl = [key, c.epoch_emission, c.tempo].join('/')
    if (keyForControl !== referenceKey) {
      const baseline = run(experiment, control)
      reference = { baseline, attack: run(experiment, control, baseline) }
      referenceKey = keyForControl
    }
    const { baseline, attack } = reference
    const defended = run(experiment, c, baseline)
    return {
      version: '1.0',
      scenario: id,
      validators: experiment.validators,
      miners: experiment.miners,
      baseline,
      attack,
      defended,
    }
  }
}
export function compare(id: ScenarioId, c = presetConfig(id, 'recommended')) {
  return createComparator()(id, c)
}
export type Comparison = ReturnType<typeof compare>
export function seriesValue(id: ScenarioId, m: Metrics) {
  if (id === 'sybil-flood') return m.sybilShare
  if (id === 'validator-collusion') return m.capture
  return m.advantage ?? 0
}
