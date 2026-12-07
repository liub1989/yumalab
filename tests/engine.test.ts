import { cosine, sigmoid } from '../src/engine/numeric.js'
import { describe, it, expect } from 'vitest'
import {
  epoch,
  config,
  defaults,
  consensusThreshold,
  liquidAlpha,
  gini,
  nakamoto,
  sum,
  normalize,
  zeros,
  type Epoch,
} from '../src/engine/yuma.js'
import {
  compare,
  classic,
  createComparator,
  prepare,
  presetConfig,
  scenarioIds,
  random,
  type ScenarioId,
} from '../src/engine/scenarios.js'
import { evaluate, policy, starterPolicy, audit } from '../src/engine/audit.js'

const basic = {
  stake: [6, 4],
  weights: [
    [0.8, 0.2],
    [0.4, 0.6],
  ],
}
const near = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(1e-9)
function verify(e: Epoch, budget: number) {
  near(sum(e.minerEmission), 0.41 * budget)
  near(sum(e.validatorEmission), 0.41 * budget)
  near(sum(e.minerEmission) + sum(e.validatorEmission) + e.ownerEmission, budget)
  near(sum(e.incentive), sum(e.rank) > 0 ? 1 : 0)
  near(sum(e.dividends), e.validatorBondShare.some((v, i) => v > 0 && e.stake[i] > 0) ? 1 : 0)
  for (const arr of Object.values(e))
    for (const x of [arr].flat(3) as number[]) {
      if (!Number.isFinite(x) || x < 0) throw Error('Invalid epoch value ' + x)
    }
  e.bonds[0].forEach((_, j) => {
    const s = sum(e.bonds.map((r) => r[j]))
    if (s !== 0) near(s, 1)
  })
}
describe('Subtensor reference vectors', () => {
  it('selects an upper-supported median on a half-stake tie', () =>
    expect(consensusThreshold([0.2, 0.8], [1, 1], 0.5)).toBe(0.8))
  it('accepts an exact nonmedian support boundary', () =>
    expect(consensusThreshold([0.1, 0.5, 0.9], [40, 40, 20], 0.6)).toBe(0.5))
  it('ignores zero stake at the upper tail', () =>
    expect(consensusThreshold([1, 0.2], [0, 5], 0.05)).toBe(0.2))
  it('selects zero with no participating stake', () =>
    expect(consensusThreshold([1, 1], [0, 0], 0.5)).toBe(0))
  it('is invariant to permutation and stake scale', () =>
    expect(consensusThreshold([0.8, 0.2], [60, 40], 0.55)).toBe(
      consensusThreshold([0.2, 0.8], [0.4, 0.6], 0.55),
    ))
  it('produces independent hand-calculated ranks and clipping', () => {
    const e = epoch(basic, defaults)
    expect(e.threshold).toEqual([0.8, 0.2])
    expect(e.clipped).toEqual([
      [0.8, 0.2],
      [0.4, 0.2],
    ])
    near(e.prerank[1], 0.36)
    near(e.rank[0], 0.64)
    near(e.rank[1], 0.2)
  })
  it('reports rank trust, sigmoid and normalized rank incentive', () => {
    const e = epoch(basic, defaults)
    near(e.trust[1], 0.2 / 0.36)
    near(e.consensus[1], 1 / (1 + Math.exp(-10 * (0.2 / 0.36 - 0.5))))
    near(e.incentive[0], 0.64 / 0.84)
  })
  it('weights classic bond delta by stake within each miner column', () => {
    const e = epoch(basic, classic(defaults))
    near(e.delta[0][0], 0.75)
    near(e.delta[0][1], 0.6)
  })
  it('uses classic 90/10 carry and column-normalized dividends', () => {
    const e = epoch(
      {
        ...basic,
        previous: [
          [0, 1],
          [1, 0],
        ],
      },
      classic(defaults),
    )
    near(e.bonds[0][0], 0.075)
    near(e.bonds[0][1], 0.96)
    near(e.dividends[0], (0.075 * 0.64) / 0.84 + (0.96 * 0.2) / 0.84)
  })
  it('uses the scaled logistic buy and sell gaps', () => {
    near(liquidAlpha(0.8, 0.2, 0.3, defaults), 0.8)
    near(liquidAlpha(0.1, 0.9, 0.3, defaults), 0.7 + 0.2 / (1 + Math.exp(-3)))
  })
  it('carries raw liquid bonds and applies stake after column normalization', () => {
    const e = epoch(basic, defaults)
    near(e.state[0][0], e.alpha[0][0] * 0.8)
    near(e.bonds[0][0], 2 / 3)
    const a = 0.6 * ((2 / 3) * 0.64 + 0.5 * 0.2),
      b = 0.4 * ((1 / 3) * 0.64 + 0.5 * 0.2)
    near(e.dividends[0], a / (a + b))
  })
  it('clears prior state for newly registered miner columns', () => {
    const c = config({ ...defaults, liquid_alpha_enabled: false, bonds_moving_avg: 1e6 })
    const e = epoch(
      {
        ...basic,
        previous: [
          [1, 0],
          [0, 1],
        ],
        reset: [0],
      },
      c,
    )
    expect(e.bonds).toEqual([
      [0, 0],
      [0, 1],
    ])
  })
  it('conserves with an all-zero matrix using the stated fallback', () => {
    const e = epoch(
      {
        stake: [2, 1],
        weights: [
          [0, 0],
          [0, 0],
        ],
      },
      defaults,
    )
    expect(e.incentive).toEqual([0, 0])
    near(e.validatorEmission[0], 41 * 2 / 3)
    verify(e, 100)
  })
  it('conserves both pools with zero total stake', () => {
    const e = epoch({ ...basic, stake: [0, 0] }, defaults)
    verify(e, 100)
    expect(e.dividends).toEqual([0, 0])
    expect(e.validatorEmission).toEqual([20.5, 20.5])
  })
  it('excludes a zero-stake validator from payouts', () =>
    expect(epoch({ ...basic, stake: [0, 1] }, defaults).dividends[0]).toBe(0))
  it('supports a single miner and validator', () =>
    verify(epoch({ stake: [2], weights: [[20]] }, defaults), 100))
  it('supports zero emissions', () => verify(epoch(basic, config({ epoch_emission: 0 })), 0))
  it('rejects ragged matrices and invalid prior state', () => {
    expect(() => epoch({ ...basic, weights: [[1], [2, 3]] }, defaults)).toThrow()
    expect(() => epoch({ ...basic, previous: [[NaN]] }, defaults)).toThrow()
  })
  it('validates negative stake and nonfinite weights', () => {
    expect(() => epoch({ ...basic, stake: [-1, 1] }, defaults)).toThrow()
    expect(() =>
      epoch(
        {
          ...basic,
          weights: [
            [Infinity, 0],
            [1, 0],
          ],
        },
        defaults,
      ),
    ).toThrow()
  })
  it('handles empty, equal and concentrated distributions', () => {
    expect(gini([])).toBe(0)
    expect(gini([4, 4, 4])).toBe(0)
    near(gini([0, 0, 9]), 2 / 3)
    expect(nakamoto([5, 3, 2])).toBe(2)
    expect(nakamoto([6, 3, 1])).toBe(1)
    expect(nakamoto([0])).toBe(0)
  })
  it('maps the reveal interval alias and rejects conflicting aliases', () => {
    expect(config({ commit_reveal_weights_interval: 4 }).commit_reveal_lag).toBe(4)
    expect(() => config({ commit_reveal_lag: 1, commit_reveal_weights_interval: 3 })).toThrow()
  })
  it.each([
    { kappa: 0 },
    { seed: 1.5 },
    { epochs: 0 },
    { commit_reveal_lag: -1 },
    { alpha_low: 0.99, alpha_high: 0.2 },
    { liquid_alpha_enabled: 'true' },
    { unknown: 15 },
  ])('rejects invalid config %j', (v) => expect(() => config(v)).toThrow())
})
describe('scenario invariants', () => {
  it.each(scenarioIds)('%s conserves every epoch in all three variants', (id) => {
    const c = presetConfig(id, 'recommended'),
      r = compare(id, c),
      pr = prepare(id, c)
    // Walk each epoch directly so tests inspect every raw weight, bond and transfer.
    for (const [mode, run] of Object.entries({
      baseline: r.baseline,
      attack: r.attack,
      defended: r.defended,
    })) {
      let prev: Epoch | undefined
      for (let t = 0; t < c.epochs; t++) {
        const input = observation(pr, t, mode === 'baseline', run.config.commit_reveal_lag)
        prev = epoch(
          {
            stake: pr.stake,
            weights: input,
            previous: prev?.state,
            reset: t === 14 ? pr.quality[t].flatMap((v, j) => (v && !pr.quality[t - 1][j] ? [j] : [])) : [],
          },
          run.config,
        )
        verify(prev, c.epoch_emission)
        expect(prev.incentive).toEqual(run.series[t].incentive)
      }
      expect(prev).toEqual(run.last)
    }
  })
  it.each(scenarioIds)('%s is byte deterministic', (id) =>
    expect(JSON.stringify(compare(id))).toBe(JSON.stringify(compare(id))),
  )
  it('computes the advantage and both retention improvements from payouts', () => {
    const { attack, defended } = compare('weight-copying')
    expect(attack.metrics.advantage!).toBeGreaterThan(1.05)
    expect(defended.metrics.advantage!).toBeLessThan(1)
    expect(defended.metrics.retention).toBeGreaterThan(attack.metrics.retention)
    expect(defended.metrics.honestValidatorShare).toBeGreaterThan(attack.metrics.honestValidatorShare)
  })
  it('observes only epoch t − 1 − lag and handles missing history', () => {
    const c = config({ epochs: 16, commit_reveal_lag: 3 }),
      e = prepare('weight-copying', c),
      r = compare('weight-copying', c)
    expect(r.defended.last.weights[4]).toEqual(normalize(e.published[11]))
    expect(r.attack.last.weights[4]).toEqual(normalize(e.published[14]))
    expect(
      compare('weight-copying', config({ epochs: 1, commit_reveal_lag: 9 })).defended.last.weights[4],
    ).toEqual(zeros(7))
  })
  it('onboards a productive miner at epoch 15', () => {
    const e = prepare('weight-copying', defaults)
    expect(e.quality[13].at(-1)).toBe(0)
    expect(e.quality[14].at(-1)).toBeGreaterThan(0.29)
  })
  it('changes benchmark paths when seed changes', () =>
    expect(prepare('custom-lab', config({ seed: 1 })).quality).not.toEqual(
      prepare('custom-lab', defaults).quality,
    ))
  it('matches attack when defenses are turned off', () => {
    const r = compare('weight-copying', classic(defaults))
    expect(r.attack).toEqual(r.defended)
  })
  it.each([
    ['sybil-flood', 0.3, 0.55, 0.35],
    ['validator-collusion', 0.35, 0.6, 0.38],
  ] as const)(
    '%s crosses policy through stake clipping under identical observations',
    (id, low, high, sponsor) => {
      const compare = createComparator()
      const { validators, miners, baseline, attack, defended } = compare(id)
      expect(attack.config.kappa).toBe(low)
      expect(defended.config.kappa).toBe(high)
      near(
        sum(validators.filter((v) => v.role !== 'Honest').map((v) => v.stake)) /
          sum(validators.map((v) => v.stake)),
        sponsor,
      )
      const alphaOnly = compare(id, { ...defended.config, kappa: low })
      const kappaOnly = compare(id, { ...attack.config, kappa: high })
      expect(alphaOnly.attack).toEqual(attack)
      expect(kappaOnly.baseline).toEqual(baseline)
      expect(alphaOnly.defended.series.map((s) => s.incentive)).toEqual(attack.series.map((s) => s.incentive))
      expect(kappaOnly.defended.series.map((s) => s.incentive)).toEqual(
        defended.series.map((s) => s.incentive),
      )
      const final = (r: typeof attack) => evaluate(id, r.metrics, starterPolicy).verdict
      expect([final(attack), final(alphaOnly.defended), final(kappaOnly.defended), final(defended)]).toEqual([
        'FAIL',
        'FAIL',
        'PASS',
        'PASS',
      ])
      expect(defended.metrics.capture).toBeLessThan(attack.metrics.capture)
      const observed = (r: typeof attack) =>
        id === 'sybil-flood' ? r.metrics.sybilShare > 0.15 : r.metrics.retention < 0.85
      expect(observed(attack)).toBe(true)
      expect(observed(defended)).toBe(false)
      // Reconstruct both aggregate retention values from the same per-miner honest reference.
      for (const r of [attack, defended]) {
        const totals = (run: typeof r) =>
          miners
            .filter((m) => m.role === 'Honest')
            .map((m) => sum(run.series.map((s) => s.incentive[m.uid - validators.length])))
        const ref = totals(baseline)
        near(r.metrics.retention, sum(totals(r).map((v, i) => Math.min(v, ref[i]))) / sum(ref))
      }
    },
  )
  it('reprices stale evaluations through faster liquid bonds at fixed weights and lag', () => {
    const { attack, defended } = compare('stale-validator')
    expect(defended.config.commit_reveal_lag).toBe(0)
    expect(defended.config.alpha_low).toBe(0.85)
    expect(defended.series.map((s) => s.incentive)).toEqual(attack.series.map((s) => s.incentive))
    expect(defended.metrics.advantage!).toBeLessThan(attack.metrics.advantage!)
    expect(defended.metrics.capture).toBeLessThan(attack.metrics.capture)
  })
  it('improves both copier yield alignment and honest retention in the mixed preset', () => {
    const { attack, defended } = compare('custom-lab')
    expect([attack.config.kappa, defended.config.kappa, defended.config.commit_reveal_lag]).toEqual([
      0.4, 0.55, 3,
    ])
    expect(attack.metrics.advantage!).toBeGreaterThan(starterPolicy.max_copier_advantage)
    expect(defended.metrics.advantage!).toBeLessThan(starterPolicy.max_copier_advantage)
    expect(defended.metrics.retention).toBeGreaterThan(attack.metrics.retention)
  })
  it.each(scenarioIds)('%s derives entitlement from the same payout pool as capture', (id) => {
    const r = compare(id),
      { series, metrics } = r.attack
    const targets = r.miners.flatMap((m, i) => (m.role === 'Honest' ? [] : [i]))
    const shares = series.map((s) =>
      targets.length
        ? sum(targets.map((i) => normalize(s.quality)[i]))
        : sum(r.validators.filter((v) => v.role !== 'Honest').map((v) => v.stake)) /
          sum(r.validators.map((v) => v.stake)),
    )
    near(metrics.captureEntitlement, sum(shares) / series.length)
    expect(metrics.captureEntitlement).toBe(r.defended.metrics.captureEntitlement)
  })
  it('exercises 600 seeded networks across extreme configurations', () => {
    const rng = random(321)
    for (let t = 0; t < 600; t++) {
      const m = 1 + Math.floor(rng() * 9),
        n = 1 + Math.floor(rng() * 10),
        stake = zeros(m).map(() => (rng() < 0.2 ? 0 : rng() * 1000))
      const weights = stake.map(() => zeros(n).map(() => (rng() < 0.25 ? 0 : rng() * 4)))
      const c = config({
        kappa: t % 2 ? 0.05 : 0.95,
        liquid_alpha_enabled: t % 3 !== 0,
        alpha_sigmoid_steepness: rng() * 65535,
        epoch_emission: rng() * 1e6,
      })
      const e = epoch({ stake, weights }, c)
      verify(e, c.epoch_emission)
      if (c.liquid_alpha_enabled)
        for (const a of e.alpha.flat()) {
          expect(a).toBeGreaterThanOrEqual(c.alpha_low)
          expect(a).toBeLessThanOrEqual(c.alpha_high)
        }
    }
  })
})
// Independent behavioral oracle for the built-in agents.
function observation(e: ReturnType<typeof prepare>, t: number, honest: boolean, lag: number) {
  return e.honest[t].map((row, i) => {
    const role = e.validators[i].role
    if (honest || role === 'Honest') return row
    if (role === 'Copier') return e.history.get(t - 1 - lag) ?? zeros(row.length)
    if (role === 'Stale') return e.honest[t - (t % 12)][i]
    const campaign = e.id !== 'validator-collusion' || Math.floor((t - 14) / 6) % 2 === 0
    return t >= 14 && campaign ? row.map((x, j) => (e.miners[j].role === 'Honest' ? x * 0.1 : 0.9)) : row
  })
}
describe('policy', () => {
  it('passes the starter suite', () => expect(audit(defaults).verdict).toBe('PASS'))
  it('fails a stricter yield ceiling', () =>
    expect(audit(defaults, { max_copier_advantage: 0.1 }).verdict).toBe('FAIL'))
  it('checks inclusive thresholds', () => {
    const m = compare('weight-copying').defended.metrics
    expect(
      evaluate('weight-copying', m, {
        max_copier_advantage: m.advantage!,
        min_honest_miner_retention: m.retention,
      }).verdict,
    ).toBe('PASS')
  })
  it('rejects malformed and empty policies', () => {
    for (const p of [
      null,
      {},
      [],
      { oops: 0 },
      { max_copier_advantage: NaN },
      { ...starterPolicy, min_honest_miner_retention: 1.2 },
    ])
      expect(() => policy(p)).toThrow()
  })
})

it('bounds deterministic transcendental approximations against platform math', () => {
  for (let i = -800; i <= 800; i++) {
    expect(Math.abs(cosine(i / 3) - Math.cos(i / 3))).toBeLessThan(2e-14)
    expect(Math.abs(sigmoid(i / 5) - 1 / (1 + Math.exp(-i / 5)))).toBeLessThan(4e-16)
  }
})
