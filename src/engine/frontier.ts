import { decimal, evaluate, policy, starterPolicy, type Policy } from './audit.js'
import {
  minerRetention,
  observations,
  payoutCohorts,
  prepare,
  presetConfig,
  scenarioIds,
  type ScenarioId,
} from './scenarios.js'
import { advanceBonds, defaults, prepareWeights, scoreEpoch, sum, zeros, type Config } from './yuma.js'

export const kappas = [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65] as const
export const lags = [0, 1, 2, 3, 4, 5] as const

export type FrontierScenario = ScenarioId | 'all'
export const combinedName = 'All 5 Scenarios · Combined Worst-Case'

function scenarioCells(scenario: ScenarioId, params: Config, rules: Policy) {
  const experiment = prepare(scenario, params)
  const control = presetConfig(scenario, 'vulnerable', params)
  const hasCopier = experiment.validators.some((v) => v.role === 'Copier')
  const { minerMask, measure } = payoutCohorts(experiment)
  const entitled = zeros(experiment.miners.length)
  for (const weights of experiment.honest) {
    const { incentive } = scoreEpoch(prepareWeights(experiment.stake, weights), control.kappa)
    for (let j = 0; j < entitled.length; j++) entitled[j] += incentive[j]
  }
  const frames = (hasCopier ? lags : [0]).map((lag) =>
    experiment.quality.map((_, t) => {
      const { weights, reset } = observations(experiment, t, lag, true)
      return { frame: prepareWeights(experiment.stake, weights), reset }
    }),
  )

  function simulate(kappa: number, lag: number) {
    // Only cumulative payouts survive an epoch. Reuse this cell's matrices in place.
    let scores: ReturnType<typeof scoreEpoch> | undefined
    let bonds: ReturnType<typeof advanceBonds> | undefined
    const earned = zeros(entitled.length),
      yields: number[] = []
    let capture = 0,
      sybilShare = 0
    for (const { frame, reset } of frames[lag]) {
      scores = scoreEpoch(frame, kappa, scores)
      bonds = advanceBonds(scores, params, bonds, reset)
      const metrics = measure(scores.incentive, bonds.dividends)
      if (metrics.advantage !== null) yields.push(metrics.advantage)
      capture += metrics.capture
      sybilShare += metrics.sybilShare
      for (let j = 0; j < earned.length; j++) earned[j] += scores.incentive[j]
    }
    const advantage = yields.length ? sum(yields) / yields.length : null
    const retention = minerRetention(earned, entitled, minerMask)
    const { verdict, checks } = evaluate(
      scenario,
      { advantage, retention, sybilShare: sybilShare / params.epochs },
      rules,
    )
    return {
      policyPass: verdict === 'PASS',
      checks,
      copierAdvantage: advantage,
      worstCopierAdvantage: yields.length ? Math.max(...yields) : null,
      attackerCapture: capture / params.epochs,
      honestMinerRetention: retention,
    }
  }
  return kappas.flatMap((kappa) => {
    // Only copying validators consult delayed observation history.
    const fixed = hasCopier ? undefined : simulate(kappa, 0)
    return lags.map((lag) => ({ kappa, lag, ...(fixed ?? simulate(kappa, lag)) }))
  })
}

type ScenarioCell = ReturnType<typeof scenarioCells>[number]
function combinedCells(params: Config, rules: Policy) {
  const grids = scenarioIds.map((id) => scenarioCells(id, params, rules))
  return grids[0].map(({ kappa, lag }, i) => {
    const scenarios = grids.map((grid, s) => {
      const { kappa, lag, ...result } = grid[i]
      return { scenario: scenarioIds[s], ...result }
    })
    const passedScenarios = scenarios.filter((s) => s.policyPass).length
    return { kappa, lag, scenarios, passedScenarios, policyPass: passedScenarios === scenarios.length }
  })
}
type CombinedCell = ReturnType<typeof combinedCells>[number]
export type FrontierCell = ScenarioCell | CombinedCell

export function cellTelemetry(scenario: FrontierScenario, cell: FrontierCell) {
  if ('scenarios' in cell) {
    return { label: 'Scenarios passing', value: `${cell.passedScenarios}/${cell.scenarios.length}` }
  }
  if (scenario === 'weight-copying' || scenario === 'custom-lab') {
    const value = cell.copierAdvantage === null ? '—' : decimal(cell.copierAdvantage, 2) + '×'
    return { label: 'Mean copier yield', value }
  }
  if (scenario === 'sybil-flood') {
    return { label: 'Sybil emission share', value: decimal(cell.attackerCapture * 100, 1) + '%' }
  }
  return { label: 'Honest miner retention', value: decimal(cell.honestMinerRetention * 100, 1) + '%' }
}

interface Grid<S extends FrontierScenario, C extends FrontierCell> {
  scenario: S
  config: Config
  policy: Policy
  cells: C[]
  recommended: C | null
}
export type Frontier = Grid<ScenarioId, ScenarioCell> | Grid<'all', CombinedCell>

export function sweep(
  scenario: ScenarioId,
  config?: Config,
  thresholds?: Policy,
): Grid<ScenarioId, ScenarioCell>
export function sweep(scenario: 'all', config?: Config, thresholds?: Policy): Grid<'all', CombinedCell>
export function sweep(scenario: FrontierScenario, config?: Config, thresholds?: Policy): Frontier
export function sweep(
  scenario: FrontierScenario,
  config: Config = scenario === 'all' ? defaults : presetConfig(scenario, 'recommended'),
  thresholds: Policy = starterPolicy,
): Frontier {
  const rules = policy(thresholds)
  const params = { ...config, epochs: Math.min(config.epochs, 60) }
  const settings = { config: params, policy: rules }
  if (scenario === 'all') {
    const cells = combinedCells(params, rules)
    const safe = cells.filter((c) => c.policyPass)
    const best = safe.sort((a, b) => a.lag - b.lag || b.kappa - a.kappa)[0]
    return { scenario, ...settings, cells, recommended: best ?? null }
  }
  const cells = scenarioCells(scenario, params, rules)
  const distance = (k: number) => Math.abs(Math.round(k * 100) - 50)
  const safe = cells.filter((c) => c.policyPass)
  const best = safe.sort(
    (a, b) => a.lag - b.lag || distance(a.kappa) - distance(b.kappa) || a.kappa - b.kappa,
  )[0]
  return { scenario, ...settings, cells, recommended: best ?? null }
}
