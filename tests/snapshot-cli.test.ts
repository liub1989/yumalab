import { it, expect, describe, beforeEach, afterEach } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { parseSnapshot, analyzeSnapshot, snapshotHeatmap } from '../src/engine/snapshot.js'
const root = process.cwd(),
  json = (path: string) => JSON.parse(readFileSync(path, 'utf8'))
const file = resolve(root, 'examples/snapshots/sn1-text-prompting.json')
const minimal = {
  netuid: 1,
  block: 1234,
  uids: [7, 10, 99],
  stake: [60, 40, 0],
  weights: [[[99, 7]], [[99, 3]], []],
  incentive: [0, 0, 1],
  dividends: [0.6, 0.4, 0],
  trust: [1, 1, 1],
  consensus: [0, 0, 1],
}
describe('metagraph', () => {
  it.each([
    [1, 360000],
    [19, 4500000],
  ])('ranks both axes of real Finney SN%i without truncating the replay', (netuid, block) => {
    const raw = readFileSync(resolve(root, `examples/snapshots/finney-sn${netuid}.json`), 'utf8')
    expect(Buffer.byteLength(raw)).toBeLessThan(150000)
    const wire = JSON.parse(raw)
    expect(wire.source).toBe('finney-mainnet-anonymized')
    expect(wire.block_hash).toMatch(/^0x[0-9a-f]{64}$/)
    expect(wire.block).toBe(block)
    expect(Date.parse(wire.captured_at)).toBeGreaterThan(Date.parse(wire.block_time))
    expect(raw).not.toMatch(/"(?:hotkeys?|coldkeys?|axon_info|ip)"\s*:|"[1-9A-HJ-NP-Za-km-z]{47,49}"/)
    expect(wire.uids).toEqual(Array.from({ length: 256 }, (_, i) => i))
    for (const row of wire.weights)
      for (const [dst, w] of row) {
        expect(dst >= 0 && dst < 256 && Number.isInteger(dst)).toBe(true)
        expect(w > 0 && w <= 65535 && Number.isInteger(w)).toBe(true)
      }
    const snap = parseSnapshot(wire),
      r = analyzeSnapshot(snap)
    expect(r.injection?.rounds).toBe(16)
    const { rows, cols } = snapshotHeatmap(snap, r.validators, r.targets)
    expect(rows).toEqual(
      [...r.validators].sort((a, b) => snap.stake[b] - snap.stake[a] || a - b).slice(0, 16),
    )
    const total = snap.weights.map((row) => row.reduce((a, b) => a + b, 0))
    const incoming = snap.uids.map((j) =>
      r.validators.reduce((v, i) => v + (total[i] ? snap.stake[i] * (snap.weights[i][j] / total[i]) : 0), 0),
    )
    expect(cols).toEqual([...r.targets].sort((a, b) => incoming[b] - incoming[a] || a - b).slice(0, 16))
    expect(rows.length).toBe(16)
    expect(cols.length).toBe(16)
  })
  it('maps sparse arbitrary UID destinations', () =>
    expect(parseSnapshot(minimal).weights).toEqual([
      [0, 0, 7],
      [0, 0, 3],
      [0, 0, 0],
    ]))
  it('accepts dense rows and numeric strings', () =>
    expect(
      parseSnapshot({
        ...minimal,
        stake: ['60', '40', '0'],
        weights: [
          [0, 0, 7],
          [0, 0, 3],
          [0, 0, 0],
        ],
      }),
    ).toEqual(parseSnapshot(minimal)))
  it('detects concentration with a strict-majority coefficient', () => {
    const r = analyzeSnapshot(parseSnapshot(minimal))
    expect(r.nakamoto).toBe(1)
    expect(r.topShare).toBe(0.6)
    expect(r.topThreeShare).toBe(1)
    expect(r.validatorCount).toBe(2)
  })
  it('has an analytic single-target copier return for both bond regimes', () => {
    const r = analyzeSnapshot(parseSnapshot(minimal), 0.25)
    expect(r.injection?.attack).toBeCloseTo(0.25, 12)
    expect(r.injection?.defended).toBeCloseTo(0.25, 12)
    expect(r.injection?.referenceStake).toBeCloseTo(100 / 3, 12)
  })
  it('reflects the injected stake in resulting dividends', () => {
    const s = parseSnapshot(json(file))
    expect(analyzeSnapshot(s, 0.25).injection!.attack).toBeGreaterThan(
      analyzeSnapshot(s, 0.1).injection!.attack,
    )
  })
  it.each(['sn1-text-prompting', 'sn19-vision-inference'])(
    'loads the %s fixture and runs the replay',
    (slug) => {
      const r = analyzeSnapshot(parseSnapshot(json(resolve(root, 'examples/snapshots/' + slug + '.json'))))
      expect(r.targets.length).toBeGreaterThan(8)
      expect(r.injection!.rounds).toBe(16)
      expect(r.injection!.defended).toBeGreaterThan(0)
      expect(r.recommendations.join(' ')).toContain('commit_reveal_lag=3')
    },
  )
  it('preserves a useful outcome for an empty weight graph', () => {
    const r = analyzeSnapshot(parseSnapshot({ ...minimal, weights: [[], [], []] }))
    expect(r.injection).toBeNull()
    expect(r.recommendations[0]).toContain('positive validator stake')
  })
  it('rejects invalid injected stake shares', () => {
    for (const f of [0, -0.1, 1, Infinity]) expect(() => analyzeSnapshot(parseSnapshot(minimal), f)).toThrow()
  })
  it.each([
    { uids: [1, 1, 2] },
    { stake: [1, 2] },
    { weights: [[[8, 2]], [], []] },
    {
      weights: [
        [
          [99, 1],
          [99, 2],
        ],
        [],
        [],
      ],
    },
    { validator_permit: [1, 0, 0] },
    { trust: [1, null, 1] },
  ])('rejects inconsistent snapshot fields %j', (bad) =>
    expect(() => parseSnapshot({ ...minimal, ...bad })).toThrow(),
  )
})
describe('CLI process and files', () => {
  let cwd: string
  beforeEach(() => {
    cwd = mkdtempSync(join(tmpdir(), 'yumalab-test-'))
  })
  afterEach(() => rmSync(cwd, { recursive: true, force: true }))
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [resolve(root, 'dist-cli/cli.js'), ...args], { cwd, encoding: 'utf8' })
  it('prints eight sweep rows and only writes the explicitly named JSON', () => {
    const args = ['sweep', '--scenario', 'weight-copying', '--epochs', '30']
    const run = cli(...args)
    expect(run.status).toBe(0)
    expect(run.stdout.match(/^0\.\d{2} +(?:(?:PASS|FAIL) *){6}$/gm)).toHaveLength(8)
    expect(run.stdout.match(/^ +(?:\d+\.\d{2}× *){6}$/gm)).toHaveLength(8)
    expect(run.stdout).toContain('Recommended κ')
    expect(readdirSync(cwd)).toEqual([])
    writeFileSync(join(cwd, 'strict.yaml'), 'max_copier_advantage: 0')
    const path = join(cwd, 'sub', 'map.json')
    const strict = cli(...args, '--policy', 'strict.yaml', '--out', path)
    expect(strict.status).toBe(0)
    expect(strict.stdout).toContain('No passing cell')
    expect(json(path).cells).toHaveLength(48)
    expect(json(path).recommended).toBeNull()
    expect(readdirSync(cwd).sort()).toEqual(['strict.yaml', 'sub'])
    expect(readdirSync(join(cwd, 'sub'))).toEqual(['map.json'])
    expect(cli('sweep', '--scenario', 'missing').status).toBe(2)
  })
  it('lists every scenario', () => {
    const r = cli('scenarios')
    expect(r.status).toBe(0)
    expect(r.stdout.trim().split('\n')).toHaveLength(5)
    expect(r.stdout).toContain('validator-collusion')
  })
  it('sweeps all five scenarios in the CLI and exports the same verdicts it prints', () => {
    const path = join(cwd, 'combined.json')
    const result = cli('sweep', '--scenario', 'all', '--out', path)
    expect(result.status).toBe(0)
    expect(result.stdout).toContain('All 5 Scenarios · Combined Worst-Case')
    expect(result.stdout).toContain('Recommended κ 0.55 · lag 2 ep')
    const grid = json(path)
    expect(grid.scenario).toBe('all')
    expect(grid.recommended).toMatchObject({ kappa: 0.55, lag: 2, passedScenarios: 5, policyPass: true })
    const values = [...result.stdout.matchAll(/(PASS|FAIL) (\d)\/5/g)]
    expect(values).toHaveLength(48)
    expect(grid.cells).toHaveLength(48)
    for (const [i, [, verdict, count]] of values.entries()) {
      expect(grid.cells[i]).toMatchObject({ passedScenarios: Number(count), policyPass: verdict === 'PASS' })
      expect(verdict === 'PASS').toBe(count === '5')
    }
    expect(cli('simulate', '--scenario', 'all').status).toBe(2)
  })
  it('initializes a usable config/policy pair in a target directory', () => {
    expect(cli('init', 'demo').status).toBe(0)
    expect(existsSync(join(cwd, 'demo', 'subnet.yaml'))).toBe(true)
    expect(cli('audit', '--policy', 'demo/policy.yaml').status).toBe(0)
  })
  it('preserves existing configuration on repeat init', () => {
    writeFileSync(join(cwd, 'policy.yaml'), 'mine')
    expect(cli('init').status).toBe(2)
    expect(readFileSync(join(cwd, 'policy.yaml'), 'utf8')).toBe('mine')
    expect(existsSync(join(cwd, 'subnet.yaml'))).toBe(false)
  })
  it('simulates from YAML plus explicit overrides and writes both reports', () => {
    const r = cli(
      'simulate',
      '--scenario',
      'stale-validator',
      '--config',
      resolve(root, 'examples/subnet.yaml'),
      '--epochs',
      '23',
      '--compare-defense',
      '--out',
      'logs/run.json',
    )
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('baseline')
    expect(json(join(cwd, 'logs/run.json')).defended.series).toHaveLength(23)
    expect(readFileSync(join(cwd, 'logs/run.md'), 'utf8')).toContain('--epochs 23')
  })
  it('returns byte-identical reports on repeated runs', () => {
    const run = () => {
      expect(cli('simulate', '--out', 'simulation-report.json').status).toBe(0)
      return readFileSync(join(cwd, 'simulation-report.json'), 'utf8')
    }
    expect(run()).toBe(run())
  })
  it('returns 0 on PASS and 1 on FAIL with full Markdown and JSON', () => {
    expect(cli('init').status).toBe(0)
    expect(cli('audit', '--policy', 'policy.yaml').status).toBe(0)
    writeFileSync(join(cwd, 'policy.yaml'), '{"max_copier_advantage":0.1}')
    const r = cli('audit', '--policy', 'policy.yaml', '--out', 'audit-report.json')
    expect(r.status).toBe(1)
    expect(json(join(cwd, 'audit-report.json')).verdict).toBe('FAIL')
    expect(readFileSync(join(cwd, 'audit-report.md'), 'utf8')).toContain('FAIL')
  })
  it('evaluates adjacent subnet settings including disabled defenses', () => {
    expect(cli('init', 'demo').status).toBe(0)
    writeFileSync(
      join(cwd, 'demo/subnet.yaml'),
      'liquid_alpha_enabled: false\ncommit_reveal_weights_interval: 0',
    )
    expect(cli('audit', '--policy', 'demo/policy.yaml').status).toBe(1)
  })
  it('inspects a snapshot and persists measured injection results', () => {
    const r = cli('inspect-snapshot', file, '--out', 'out.json')
    expect(r.status).toBe(0)
    expect(r.stdout).toContain('Nakamoto')
    expect(json(join(cwd, 'out.json')).injection.attack).toBeGreaterThan(0)
  })
  it.each([
    [
      'simulate',
      ['simulate', '--scenario', 'sybil-flood', '--compare-defense'],
      0,
      /attack.*FAIL[\s\S]+defended.*PASS/,
    ],
    [
      'passing audit',
      [
        'audit',
        '--policy',
        resolve(root, 'examples/policy.yaml'),
        '--config',
        resolve(root, 'examples/subnet.yaml'),
      ],
      0,
      /Policy verdict PASS/,
    ],
    [
      'vulnerable audit',
      [
        'audit',
        '--policy',
        resolve(root, 'examples/policy.yaml'),
        '--config',
        resolve(root, 'examples/vulnerable-subnet.yaml'),
      ],
      1,
      /Policy verdict FAIL/,
    ],
  ] as const)('%s writes only stdout when --out is omitted', (_label, args, code, output) => {
    const r = cli(...args)
    expect(r.status).toBe(code)
    expect(r.stdout).toMatch(output)
    expect(r.stderr).toBe('')
    expect(readdirSync(cwd)).toEqual([])
  })
  it.each(['simulate', 'audit'])('%s respects the literal output path and writes only its sibling', (sub) => {
    expect(cli(sub, '--out', 'nested/result').status).toBe(0)
    expect(readdirSync(cwd)).toEqual(['nested'])
    expect(readdirSync(join(cwd, 'nested')).sort()).toEqual(['result', 'result.md'])
    expect(json(join(cwd, 'nested/result')).version).toBe('1.0')
    expect(readFileSync(join(cwd, 'nested/result.md'), 'utf8')).toMatch(/^# YumaLab/)
  })
  it('prints the same six-line SDK bridge as the README without creating files', () => {
    const r = cli('inspect-snapshot', '--export-script')
    const bridge = readFileSync(resolve(root, 'examples/export-metagraph.py'), 'utf8')
    expect(r.status).toBe(0)
    expect(r.stdout).toBe(bridge)
    expect(bridge.trimEnd().split('\n')).toHaveLength(6)
    expect(readFileSync(resolve(root, 'README.md'), 'utf8')).toContain('```python\n' + bridge + '```')
    expect(readdirSync(cwd)).toEqual([])
  })
  it('signals invalid input distinctly from policy failure', () => {
    expect(cli('simulate', '--scenario', 'typo').status).toBe(2)
    expect(cli('audit', '--policy', 'missing.yaml').status).toBe(2)
    expect(cli('simulate', '--liquid-alpha-enabled', 'maybe').status).toBe(2)
  })
})
