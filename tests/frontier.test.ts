import { describe, expect, it } from 'vitest'
import { evaluate, starterPolicy } from '../src/engine/audit.js'
import { kappas, lags, sweep } from '../src/engine/frontier.js'
import { createComparator, presetConfig, scenarioIds } from '../src/engine/scenarios.js'

describe('safety frontier', () => {
  it.each(scenarioIds)('matches all 48 direct %s simulations in each bond regime', (id) => {
    const direct = createComparator()
    for (const liquid of [true, false]) {
      const config = {
        ...presetConfig(id, 'recommended'),
        seed: 77,
        epochs: 31,
        liquid_alpha_enabled: liquid,
      }
      const f = sweep(id, config)
      expect(f.cells.map((c) => [c.kappa, c.lag])).toEqual(kappas.flatMap((k) => lags.map((l) => [k, l])))
      for (const cell of f.cells) {
        const run = direct(id, { ...config, kappa: cell.kappa, commit_reveal_lag: cell.lag }).defended
        const { verdict, checks } = evaluate(id, run.metrics, starterPolicy)
        const yields = run.series.flatMap((s) => (s.advantage === null ? [] : [s.advantage]))
        expect(cell).toMatchObject({
          policyPass: verdict === 'PASS',
          checks,
          copierAdvantage: run.metrics.advantage,
          worstCopierAdvantage: yields.length ? Math.max(...yields) : null,
          attackerCapture: run.metrics.capture,
          honestMinerRetention: run.metrics.retention,
        })
      }
      const safe = f.cells.filter((c) => c.policyPass)
      if (safe.length) {
        const lag = Math.min(...safe.map((c) => c.lag))
        expect(f.recommended?.lag).toBe(lag)
        const nearest = Math.min(...safe.filter((c) => c.lag === lag).map((c) => Math.abs(c.kappa - 0.5)))
        expect(Math.abs(f.recommended!.kappa - 0.5)).toBeCloseTo(nearest, 14)
      } else expect(f.recommended).toBeNull()
    }
  })
  it('combines every scenario at matching coordinates under the same edited config and policy', () => {
    const config = { ...presetConfig('stale-validator', 'recommended'), epochs: 32, seed: 71 }
    const rules = { max_sybil_emission_share: 0.12, min_honest_miner_retention: 0.9 }
    const combined = sweep('all', config, rules)
    const singles = scenarioIds.map((id) => sweep(id, config, rules))
    expect(combined.cells).toHaveLength(48)
    for (const [i, cell] of combined.cells.entries()) {
      const expected = singles.map((grid) => {
        const { kappa, lag, ...result } = grid.cells[i]
        expect([cell.kappa, cell.lag]).toEqual([kappa, lag])
        return { scenario: grid.scenario, ...result }
      })
      expect(cell.scenarios).toEqual(expected)
      expect(cell.passedScenarios).toBe(expected.filter((s) => s.policyPass).length)
      expect(cell.policyPass).toBe(expected.every((s) => s.policyPass))
    }
    const safe = combined.cells.filter((c) => c.policyPass)
    const lag = Math.min(...safe.map((c) => c.lag))
    expect(combined.recommended).toMatchObject({
      lag,
      kappa: Math.max(...safe.filter((c) => c.lag === lag).map((c) => c.kappa)),
    })
    expect(sweep('all', config, { max_copier_advantage: 0 }).recommended).toBeNull()
  })
  it('uses the edited rules, reports an empty feasible set, and repeats deterministically', () => {
    const config = { ...presetConfig('weight-copying', 'recommended'), epochs: 90 }
    const first = sweep('weight-copying', config, { max_copier_advantage: 0 })
    expect(first.recommended).toBeNull()
    expect(first.cells.every((c) => !c.policyPass)).toBe(true)
    expect(first.config.epochs).toBe(60)
    expect(sweep('weight-copying', config, { max_copier_advantage: 0 })).toEqual(first)
  })
})
