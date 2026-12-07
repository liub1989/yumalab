import { describe, expect, it } from 'vitest'
import { consensusThreshold, defaults, epoch, liquidAlpha } from '../src/engine/yuma.js'
import { random } from '../src/engine/scenarios.js'

// opentensor/subtensor 3efc1d78, epoch/{run_epoch,math}.rs. These vectors
// concern post-mask weights, normalized scores and the alpha_sigmoid helper.
const max = 65535
describe('Subtensor sparse Yuma reference', () => {
  it.each(
    [
      [0, 1, 2, 3],
      [1, 1, 1, 0],
      [0.13, 0.41, 0.46, 0],
      [1, 32768, max, 0],
      [max, 0, 0, 1],
    ].map((values) => ({ values })),
  )('round-trips a max-scaled u16 submission through epoch row normalization ($values)', ({ values }) => {
    const mass = values.reduce((a, b) => a + b)
    const expected = values.map((x) => x / mass)
    const wire = values.map((x) => Math.round((max * x) / Math.max(...values)))
    expect(Math.max(...wire)).toBe(max)
    const row = epoch({ stake: [1], weights: [wire] }, defaults).weights[0]
    const wireMass = BigInt(wire.reduce((a, b) => a + b))
    row.forEach((x, j) => {
      const fixed32 = Number((BigInt(wire[j]) << 32n) / wireMass) / 2 ** 32
      expect(Math.abs(x - fixed32)).toBeLessThan(2 ** -32)
      expect(Math.abs(x - expected[j])).toBeLessThan(1e-4)
    })
    expect(row.map((x) => Math.round((max * x) / Math.max(...row)))).toEqual(wire)
  })
  it('takes the upper score at exactly half support and the lower score just above half', () => {
    for (const weights of [
      [0.8, 0.2],
      [0.2, 0.8],
    ]) {
      expect(consensusThreshold(weights, [0.5, 0.5], 0.5)).toBe(0.8)
      expect(consensusThreshold(weights, [0.5, 0.5], 0.5 + 2 ** -32)).toBe(0.2)
    }
    expect(
      epoch(
        {
          stake: [0.5, 0.5],
          weights: [
            [4, 1],
            [1, 4],
          ],
        },
        defaults,
      ).threshold,
    ).toEqual([0.8, 0.8])
  })
  for (const liquid_alpha_enabled of [true, false]) {
    const c = { ...defaults, liquid_alpha_enabled }
    it(`keeps empty score vectors zero and pays the lab validator fallback by stake (liquid=${liquid_alpha_enabled})`, () => {
      const r = epoch(
        {
          stake: [1, 3],
          weights: [
            [0, 0],
            [0, 0],
          ],
        },
        c,
      )
      for (const key of ['threshold', 'rank', 'incentive', 'dividends'] as const)
        expect(r[key]).toEqual([0, 0])
      expect(r.bonds).toEqual([
        [0, 0],
        [0, 0],
      ])
      expect(r.validatorEmission).toEqual([10.25, 30.75])
      expect(r.minerEmission).toEqual([20.5, 20.5])
    })
    it(`pays a single validator and gives a dormant miner zero incentive (liquid=${liquid_alpha_enabled})`, () => {
      const r = epoch({ stake: [11], weights: [[3, 1, 0]] }, c)
      expect(r.incentive).toEqual([0.75, 0.25, 0])
      expect(r.dividends).toEqual([1])
      expect(r.bonds).toEqual([[1, 1, 0]])
      const idle = epoch(
        {
          stake: [1, 3],
          weights: [
            [0, 0],
            [1, 3],
          ],
        },
        c,
      )
      expect(idle.dividends).toEqual([0, 1])
    })
  }
  it('bounds 1,000 seeded triples and sharpens the transition on both buy and sell branches', () => {
    const rng = random(0x51b7)
    for (let i = 0; i < 1000; i++) {
      const w = rng(),
        b = rng(),
        threshold = rng()
      const low = rng() * 0.5,
        high = 0.5 + 0.5 * rng()
      const config = { ...defaults, alpha_low: low, alpha_high: high, alpha_sigmoid_steepness: 150 }
      const diff = w >= b ? Math.max(0, w - threshold) : b - w
      const a = liquidAlpha(w, b, threshold, config)
      expect(a).toBeGreaterThanOrEqual(low)
      expect(a).toBeLessThanOrEqual(high)
      expect(a).toBeCloseTo(low + (high - low) / (1 + Math.exp(-1.5 * (diff - 0.5))), 13)
      const higherGap = w >= b
        ? liquidAlpha((1 + w) / 2, b, threshold / 2, config)
        : liquidAlpha(w / 2, (1 + b) / 2, threshold, config)
      expect(higherGap).toBeGreaterThan(a)
      const steep = liquidAlpha(w, b, threshold, { ...config, alpha_sigmoid_steepness: 1200 })
      expect(steep).toBeGreaterThanOrEqual(low)
      expect(steep).toBeLessThanOrEqual(high)
      if (diff < 0.5) expect(steep).toBeLessThan(a)
      else if (diff > 0.5) expect(steep).toBeGreaterThan(a)
      else expect(steep).toBe(a)
    }
    for (const slope of [0, 100, 65535]) {
      const c = { ...defaults, alpha_sigmoid_steepness: slope }
      expect(liquidAlpha(0.75, 0.25, 0.25, c)).toBe(0.8)
      expect(liquidAlpha(0.25, 0.75, 0, c)).toBe(0.8)
      expect(liquidAlpha(0, 1, 0, { ...c, alpha_low: 0.4, alpha_high: 0.4 })).toBe(0.4)
    }
  })
})
