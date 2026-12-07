import { evaluate, policy, starterPolicy, type Policy } from './audit.js'
import {
  minerRetention,
  observations,
  payoutCohorts,
  prepare,
  presetConfig,
  run,
  type ScenarioId,
} from './scenarios.js'
import { advanceBonds, prepareWeights, scoreEpoch, sum, zeros, type Matrix, type Config } from './yuma.js'

export const kappas = [0.3, 0.35, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65] as const
export const lags = [0, 1, 2, 3, 4, 5] as const

export function sweep(
  scenario: ScenarioId,
  config: Config = presetConfig(scenario, 'recommended'),
  thresholds: Policy = starterPolicy,
) {
  const rules = policy(thresholds)
  const params = { ...config, epochs: Math.min(config.epochs, 60) }
  const experiment = prepare(scenario, params)
  const baseline = run(experiment, presetConfig(scenario, 'vulnerable', params))
  const hasCopier = experiment.validators.some((v) => v.role === 'Copier')
  const { minerMask, measure } = payoutCohorts(experiment)
  const entitled = experiment.miners.map((_, j) => sum(baseline.series.map((s) => s.incentive[j])))
  const frames = (hasCopier ? lags : [0]).map((lag) =>
    experiment.quality.map((_, t) => {
      const { weights, reset } = observations(experiment, t, lag, true)
      return { frame: prepareWeights(experiment.stake, weights), reset }
    }),
  )

  function simulate(kappa: number, lag: number) {
    let state: Matrix | undefined
    const earned = zeros(entitled.length),
      yields: number[] = []
    let capture = 0,
      sybilShare = 0
    for (const { frame, reset } of frames[lag]) {
      const scores = scoreEpoch(frame, kappa)
      const next = advanceBonds(scores, params, state, reset)
      state = next.state
      const metrics = measure(scores.incentive, next.dividends)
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
  const cells = kappas.flatMap((kappa) => {
    // Only copying validators consult delayed observation history.
    const fixed = hasCopier ? undefined : simulate(kappa, 0)
    return lags.map((lag) => ({ kappa, lag, ...(fixed ?? simulate(kappa, lag)) }))
  })
  // Lexicographic minimum of two friction costs is Pareto-optimal among passing cells.
  const distance = (k: number) => Math.abs(Math.round(k * 100) - 50)
  const safe = cells.filter((c) => c.policyPass)
  const recommended = safe.length
    ? safe.sort((a, b) => a.lag - b.lag || distance(a.kappa) - distance(b.kappa) || a.kappa - b.kappa)[0]
    : null
  return { scenario, config: params, policy: rules, cells, recommended }
}
export type Frontier = ReturnType<typeof sweep>
export type FrontierCell = Frontier['cells'][number]
