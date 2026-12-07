#!/usr/bin/env node
import { readFileSync, writeFileSync, existsSync, mkdirSync, copyFileSync, constants } from 'node:fs'
import { dirname, extname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { parse } from 'yaml'
import { config, defaults, type Config } from './engine/yuma.js'
import { compare, presetConfig, scenarioIds, scenarios, type ScenarioId } from './engine/scenarios.js'
import {
  policy,
  starterPolicy,
  audit,
  auditMarkdown,
  simulationReport,
  comparisonSettings,
  simulationMarkdown,
  decimal,
} from './engine/audit.js'
import { cellTelemetry, combinedName, kappas, lags, sweep } from './engine/frontier.js'
import { analyzeSnapshot, parseSnapshot } from './engine/snapshot.js'

const usage = `YumaLab 1.0   ·   Offline incentive workbench

  yumalab scenarios
  yumalab simulate --scenario weight-copying [--compare-defense] [--config subnet.yaml] [--out report.json]
  yumalab sweep --scenario <all|scenario-id> [--policy policy.yaml] [--out frontier.json]
  yumalab audit --policy policy.yaml [--config subnet.yaml] [--out audit.json]
  yumalab init [directory]
  yumalab inspect-snapshot metagraph.json [--copier-share 0.15] [--out snapshot-audit.json]

  yumalab inspect-snapshot --export-script   # Python SDK 10.5.0 bridge; pipe to python

  Simulation accepts subnet keys as flags, e.g. --kappa 0.55 --commit-reveal-lag 3.
  Simulate and audit print to stdout. Use --out <file.json> to save JSON and sibling Markdown. Policy failure exits 1.`
const read = (file: string) => parse(readFileSync(file, 'utf8'))
function reports(path: string, data: unknown, md: string) {
  const suffix = extname(path)
  const stem = suffix && suffix.toLowerCase() !== '.md' ? path.slice(0, -suffix.length) : path
  const markdown = stem + '.md'
  mkdirSync(dirname(resolve(path)), { recursive: true })
  writeFileSync(path, JSON.stringify(data, null, 2) + '\n')
  writeFileSync(markdown, md)
  console.log('\nSaved ' + path + ' and ' + markdown)
}
function main(argv: string[]) {
  const [sub, ...rest] = argv
  if (!sub || sub === '--help' || sub === '-h' || rest.includes('--help')) {
    console.log(usage)
    return 0
  }
  if (sub === '--version') {
    console.log('1.0.0')
    return 0
  }
  const strings = (names: string[]) =>
    Object.fromEntries(names.map((name) => [name, { type: 'string' as const }]))
  const parameterNames = Object.keys(defaults).map((k) => k.replaceAll('_', '-'))
  const options =
    sub === 'simulate' || sub === 'audit' || sub === 'sweep'
      ? {
          ...strings([
            'config',
            'policy',
            'out',
            'policy-json',
            ...parameterNames,
            'commit-reveal-weights-interval',
            ...(sub !== 'audit' ? ['scenario'] : []),
          ]),
          ...(sub === 'simulate' ? { 'compare-defense': { type: 'boolean' as const } } : {}),
        }
      : sub === 'inspect-snapshot'
        ? { ...strings(['copier-share', 'out']), 'export-script': { type: 'boolean' as const } }
        : strings(sub === 'init' ? ['dir'] : [])
  const parsed = parseArgs({ args: rest, options, allowPositionals: true })
  const flags = parsed.values as Record<string, string | undefined>,
    paths = parsed.positionals
  if (paths.length > (['init', 'inspect-snapshot'].includes(sub) ? 1 : 0))
    throw Error('Unexpected positional argument')
  if (sub === 'scenarios') {
    for (const id of scenarioIds) console.log(id.padEnd(21) + scenarios[id].description)
    return 0
  }
  if (sub === 'init') {
    const dir = flags.dir ?? paths[0] ?? '.'
    mkdirSync(dir, { recursive: true })
    const files = ['subnet.yaml', 'policy.yaml']
    for (const file of files)
      if (existsSync(join(dir, file))) throw Error('File already exists: ' + join(dir, file))
    for (const file of files)
      copyFileSync(new URL('../examples/' + file, import.meta.url), join(dir, file), constants.COPYFILE_EXCL)
    console.log('Created subnet.yaml and policy.yaml in ' + resolve(dir))
    return 0
  }
  if (sub === 'inspect-snapshot') {
    if (flags['export-script']) {
      if (paths.length || flags.out || flags['copier-share'])
        throw Error('--export-script takes no other arguments')
      process.stdout.write(readFileSync(new URL('../examples/export-metagraph.py', import.meta.url), 'utf8'))
      return 0
    }
    if (!paths[0]) throw Error('Expected a metagraph JSON path')
    const result = analyzeSnapshot(
      parseSnapshot(JSON.parse(readFileSync(paths[0], 'utf8'))),
      Number(flags['copier-share'] ?? 0.15),
    )
    console.log(
      'SN' +
        result.netuid +
        '   Block ' +
        result.block +
        '   ' +
        result.uidCount +
        ' UIDs\nStake Gini ' +
        decimal(result.gini) +
        '   Nakamoto ' +
        result.nakamoto +
        '   Top holder ' +
        decimal(100 * result.topShare, 1) +
        '%',
    )
    if (result.injection)
      console.log(
        'Injected copier dividend share · Classic ' +
          decimal(result.injection.attack * 100, 2) +
          '% → Defended ' +
          decimal(result.injection.defended * 100, 2) +
          '%',
      )
    console.log(result.recommendations.join('\n'))
    if (flags.out) {
      mkdirSync(dirname(resolve(flags.out)), { recursive: true })
      writeFileSync(flags.out, JSON.stringify(result, null, 2) + '\n')
    }
    return 0
  }
  if (sub !== 'simulate' && sub !== 'audit' && sub !== 'sweep') throw Error('Unknown command: ' + sub)
  const id = (flags.scenario ?? 'weight-copying') as ScenarioId | 'all'
  if (id !== 'all' && !scenarioIds.includes(id)) throw Error('Unknown scenario: ' + id)
  const adjacent = join(dirname(flags.policy ?? '.'), 'subnet.yaml')
  const path = flags.config ?? (existsSync(adjacent) ? adjacent : undefined)
  const base = path
    ? config(read(path))
    : sub === 'audit' || id === 'all'
      ? defaults
      : presetConfig(id, 'recommended')
  const overrides: Record<string, unknown> = {}
  for (const key of [...parameterNames, 'commit-reveal-weights-interval'])
    if (flags[key] !== undefined) {
      const name = key.replaceAll('-', '_'),
        value = flags[key]!
      if (name === 'liquid_alpha_enabled' && !['true', 'false'].includes(value))
        throw Error('Use true or false for Liquid Alpha')
      overrides[name === 'commit_reveal_weights_interval' ? 'commit_reveal_lag' : name] =
        name === 'liquid_alpha_enabled' ? value === 'true' : Number(value)
    }
  const params: Config = config({ ...base, ...overrides })
  const rules = flags['policy-json']
    ? policy(JSON.parse(flags['policy-json']))
    : flags.policy
      ? policy(read(flags.policy))
      : sub === 'audit' && existsSync('policy.yaml')
        ? policy(read('policy.yaml'))
        : starterPolicy
  if (sub === 'sweep') {
    const frontier = sweep(id, params, rules)
    console.log(
      `${id === 'all' ? combinedName : scenarios[id].name} · ${frontier.config.epochs} epochs · seed ${params.seed} · Liquid Alpha ${params.liquid_alpha_enabled ? 'ON' : 'OFF'}`,
    )
    const width = id === 'all' ? 8 : 6
    if (id !== 'all') console.log(cellTelemetry(id, frontier.cells[0]).label + ' below each verdict')
    console.log('κ / lag  ' + lags.map((lag) => String(lag).padStart(width)).join('  '))
    for (const kappa of kappas) {
      const row = frontier.cells.filter((c) => c.kappa === kappa)
      const values = row.map((c) => {
        const verdict = c.policyPass ? 'PASS' : 'FAIL'
        return id === 'all' ? verdict + ' ' + cellTelemetry(id, c).value : verdict.padStart(width)
      })
      console.log(kappa.toFixed(2).padEnd(9) + values.join('  '))
      if (id !== 'all') {
        console.log(' '.repeat(9) + row.map((c) => cellTelemetry(id, c).value.padStart(width)).join('  '))
      }
    }
    const best = frontier.recommended
    console.log(best ? `Recommended κ ${best.kappa.toFixed(2)} · lag ${best.lag} ep` : 'No passing cell')
    if (flags.out !== undefined) {
      mkdirSync(dirname(resolve(flags.out)), { recursive: true })
      writeFileSync(flags.out, JSON.stringify(frontier, null, 2) + '\n')
    }
    return 0
  }
  if (sub === 'audit') {
    const result = audit(params, rules)
    for (const row of result.scenarios)
      console.log(
        row.verdict.padEnd(5) +
          ' ' +
          row.scenario.padEnd(21) +
          row.checks.map((c) => c.name + '=' + decimal(c.actual)).join('  '),
      )
    console.log('Policy verdict ' + result.verdict)
    if (flags.out !== undefined) reports(flags.out, result, auditMarkdown(result))
    return result.verdict === 'PASS' ? 0 : 1
  }
  if (id === 'all') throw Error('The all scenario is available for sweep')
  const report = simulationReport(compare(id, params), rules)
  console.log(scenarios[id].name + ' · ' + params.epochs + ' epochs · seed ' + params.seed)
  if (flags['compare-defense']) console.log(comparisonSettings(report))
  console.log('Variant     Yield ratio   Capture   Miner retention   Verdict')
  const variants = flags['compare-defense']
    ? (['baseline', 'attack', 'defended'] as const)
    : (['defended'] as const)
  for (const key of variants) {
    const m = report[key].metrics
    console.log(
      key.padEnd(12) +
        decimal(m.advantage).padEnd(14) +
        (decimal(m.capture * 100, 2) + '%').padEnd(10) +
        (decimal(m.retention * 100, 2) + '%').padEnd(18) +
        report.results[key].verdict,
    )
  }
  if (flags['compare-defense'])
    console.log(
      'Defense Δ   capture ' +
        decimal((report.defended.metrics.capture - report.attack.metrics.capture) * 100, 2) +
        ' pp   retention ' +
        decimal((report.defended.metrics.retention - report.attack.metrics.retention) * 100, 2) +
        ' pp',
    )
  if (flags.out !== undefined) reports(flags.out, report, simulationMarkdown(report))
  return 0
}
try {
  process.exitCode = main(process.argv.slice(2))
} catch (error) {
  console.error('yumalab: ' + (error instanceof Error ? error.message : String(error)))
  process.exitCode = 2
}
