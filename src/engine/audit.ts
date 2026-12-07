import {
  compare,
  scenarioIds,
  scenarios,
  type Comparison,
  type Metrics,
  type ScenarioId,
} from './scenarios.js'
import { defaults, type Config } from './yuma.js'

export const starterPolicy = {
  max_copier_advantage: 1.05,
  max_sybil_emission_share: 0.15,
  min_honest_miner_retention: 0.85,
}
export type Policy = Partial<typeof starterPolicy>
export function policy(input: unknown): Policy {
  if (!input || typeof input !== 'object' || Array.isArray(input) || !Object.keys(input).length)
    throw Error('Policy must contain at least one threshold')
  for (const [key, value] of Object.entries(input)) {
    if (
      !Object.hasOwn(starterPolicy, key) ||
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      value < 0 ||
      (key !== 'max_copier_advantage' && value > 1)
    )
      throw Error('Invalid policy threshold: ' + key)
  }
  return { ...input } as Policy
}
export interface Check {
  name: keyof Policy
  actual: number
  limit: number
  pass: boolean
}
export function evaluate(
  id: ScenarioId,
  m: Pick<Metrics, 'advantage' | 'sybilShare' | 'retention'>,
  p: Policy,
) {
  const checks: Check[] = []
  function check(name: keyof Policy, actual: number) {
    const limit = p[name]
    if (limit !== undefined)
      checks.push({ name, actual, limit, pass: name.startsWith('min_') ? actual >= limit : actual <= limit })
  }
  if ((id === 'weight-copying' || id === 'custom-lab') && m.advantage !== null)
    check('max_copier_advantage', m.advantage)
  if (id === 'sybil-flood') check('max_sybil_emission_share', m.sybilShare)
  check('min_honest_miner_retention', m.retention)
  return { checks, verdict: checks.every((x) => x.pass) ? ('PASS' as const) : ('FAIL' as const) }
}
export function audit(config: Config, thresholds: Policy = starterPolicy) {
  const rules = policy(thresholds)
  const rows = scenarioIds.map((id) => {
    const { baseline, attack, defended } = compare(id, config)
    return {
      scenario: id,
      baseline: baseline.metrics,
      attack: attack.metrics,
      defended: defended.metrics,
      ...evaluate(id, defended.metrics, rules),
    }
  })
  return {
    version: '1.0',
    config,
    policy: rules,
    scenarios: rows,
    verdict: rows.every((x) => x.verdict === 'PASS') ? 'PASS' : 'FAIL',
  }
}
export type Audit = ReturnType<typeof audit>
export const decimal = (n: number | null, places = 3) => (n === null ? '—' : n.toFixed(places))
export function simulationReport(r: Comparison, p: Policy = starterPolicy) {
  return {
    ...r,
    policy: p,
    results: {
      baseline: evaluate(r.scenario, r.baseline.metrics, p),
      attack: evaluate(r.scenario, r.attack.metrics, p),
      defended: evaluate(r.scenario, r.defended.metrics, p),
    },
  }
}
export function command(id: ScenarioId, c: Config, p: Policy = starterPolicy) {
  const args = ['yumalab simulate --scenario', id, '--compare-defense']
  for (const k of Object.keys(defaults) as (keyof Config)[])
    args.push('--' + k.replaceAll('_', '-'), String(c[k]))
  if (JSON.stringify(p) !== JSON.stringify(starterPolicy))
    args.push('--policy-json', "'" + JSON.stringify(p) + "'")
  return args.join(' ')
}
export function comparisonSettings({ attack, defended }: Comparison) {
  const describe = (c: Config) => {
    const bond = c.liquid_alpha_enabled
      ? `liquid α ${c.alpha_low}–${c.alpha_high}`
      : `classic α ${decimal(1 - c.bonds_moving_avg / 1e6, 2)}`
    return `κ ${decimal(c.kappa, 2)}, ${bond}, lag ${c.commit_reveal_lag}`
  }
  return describe(attack.config) + ' → ' + describe(defended.config)
}
export function simulationMarkdown(report: ReturnType<typeof simulationReport>) {
  const rows = (['baseline', 'attack', 'defended'] as const).map((key) => {
    const m = report[key].metrics
    return [
      key,
      decimal(m.advantage),
      decimal(m.capture),
      decimal(m.captureRatio),
      decimal(m.retention),
      decimal(m.honestValidatorShare),
      decimal(m.gini),
      m.nakamoto,
      report.results[key].verdict,
    ].join(' | ')
  })
  return [
    '# YumaLab simulation · ' + scenarios[report.scenario].name,
    '',
    comparisonSettings(report),
    '',
    'Variant | Yield ratio | Capture share | Capture ratio | Miner retention | Honest validator share | Gini | Nakamoto | Policy',
    '--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---',
    ...rows,
    '',
    '## Policy checks',
    '',
    ...report.results.defended.checks.map(
      (x) =>
        '- ' +
        x.name +
        ' = ' +
        decimal(x.actual) +
        ' (threshold ' +
        x.limit +
        ') ' +
        (x.pass ? 'PASS' : 'FAIL'),
    ),
    '',
    '## Reproduce',
    '',
    '```sh',
    command(report.scenario, report.defended.config, report.policy),
    '```',
    '',
  ].join('\n')
}
export function auditMarkdown(report: Audit) {
  return [
    '# YumaLab policy audit · ' + report.verdict,
    '',
    'Scenario | Check | Observed | Limit | Verdict',
    '--- | --- | ---: | ---: | ---',
    ...report.scenarios.flatMap((r) =>
      r.checks.map((c) =>
        [r.scenario, c.name, decimal(c.actual), c.limit, c.pass ? 'PASS' : 'FAIL'].join(' | '),
      ),
    ),
    '',
    '## Evaluated subnet',
    '',
    '```json',
    JSON.stringify(report.config, null, 2),
    '```',
    '',
  ].join('\n')
}
