import {
  createComparator,
  presetConfig,
  scenarios,
  scenarioIds,
  type Comparison,
  type ScenarioId,
  type Run,
} from '../engine/scenarios.js'
import { config, type Config } from '../engine/yuma.js'
import {
  evaluate,
  starterPolicy,
  simulationReport,
  simulationMarkdown,
  command,
  type Policy,
} from '../engine/audit.js'
import { drawChart } from './chart.js'
import { icon, help, slider, uid, pct, ratio, metricTone, save, copy } from './ui.js'

export let scenario: ScenarioId = 'weight-copying',
  params = presetConfig(scenario, 'recommended')
export function applyFrontier(kappa: number, lag: number, liquid: boolean, id = scenario) {
  if (scenario !== id) {
    scenario = id
    group = 'All'
    filter = 'all'
  }
  params = config({ ...params, kappa, commit_reveal_lag: lag, liquid_alpha_enabled: liquid })
}
const compare = createComparator()
export let result: Comparison
export let activePolicy: Policy = { ...starterPolicy }
export function setPolicy(p: Policy) {
  activePolicy = { ...p }
}
let smooth = true,
  group = 'All',
  filter = 'all',
  variant: 'baseline' | 'attack' | 'defended' = 'defended',
  sort = 'priority',
  ascending = true,
  open = false
const byId = (id: string) => document.getElementById(id)!
function simulate() {
  const start = performance.now()
  result = compare(scenario, params)
  document.documentElement.dataset.computeMs = (performance.now() - start).toFixed(3)
}
function defenseOn() {
  const target = presetConfig(scenario, 'recommended', params)
  return (Object.keys(target) as (keyof Config)[]).every((k) => params[k] === target[k])
}
function controls() {
  return `<div class="rail-title">${icon('setup', 19)}<h2>Experiment setup</h2></div><div class="rail-block"><label class="label" for="scenario">Scenario preset</label><select id="scenario">${scenarioIds
    .map(
      (s) =>
        '<option value="' +
        s +
        '" ' +
        (s === scenario ? 'selected' : '') +
        '>' +
        scenarios[s].name +
        '</option>',
    )
    .join(
      '',
    )}</select><div class="defense-box"><div>${icon('shield')}<strong>Recommended defense</strong></div><p>${scenarios[scenario].guidance}</p><button id="apply-defense" aria-pressed="${defenseOn()}">${icon(defenseOn() ? 'check' : 'shield')}${defenseOn() ? 'Defense applied' : 'Apply Recommended Defense'}</button></div></div><div class="rail-block"><div class="group-title"><strong>Hyperparameters</strong><button class="icon-btn" id="reset" title="Reset parameters" aria-label="Reset parameters">${icon('reset')}</button></div>${slider(
    'kappa',
    'κ (Kappa)',
    params.kappa,
    0.05,
    0.95,
    0.01,
    params.kappa.toFixed(2),
    'Kappa is the stake fraction that must support a miner’s weight for that weight to survive clipping.',
  )}${slider(
    'bonds_moving_avg',
    'Bond EMA',
    params.bonds_moving_avg,
    0,
    1000000,
    10000,
    params.bonds_moving_avg.toLocaleString('en-US'),
    'The moving average sets how much of the prior classic bond carries into the next epoch.',
  )}<div class="toggle-row"><label for="liquid_alpha_enabled">Liquid Alpha</label>${help('Liquid Alpha', 'Liquid Alpha gives each validator–miner bond its own bounded update rate.')}<button id="liquid_alpha_enabled" role="switch" aria-label="Liquid Alpha" aria-checked="${params.liquid_alpha_enabled}"><i></i></button></div><div class="alpha-pair">${slider('alpha_low', 'Alpha low', params.alpha_low, 0, 1, 0.01, params.alpha_low.toFixed(2))}${slider('alpha_high', 'Alpha high', params.alpha_high, 0, 1, 0.01, params.alpha_high.toFixed(2))}</div>${slider(
    'commit_reveal_lag',
    'Commit-Reveal Lag',
    params.commit_reveal_lag,
    0,
    10,
    1,
    params.commit_reveal_lag + ' ep',
    'The reveal lag delays the public weights available to copying validators by extra epochs.',
  )}${slider('epochs', 'Epochs', params.epochs, 1, 120, 1, String(params.epochs))}</div><div class="rail-foot"><span class="mono">τ</span> Emission budget <b>${params.epoch_emission} τ / epoch</b></div>`
}
function verdict(run: Run) {
  return evaluate(scenario, run.metrics, activePolicy)
}
function cards() {
  const a = result.attack.metrics,
    d = result.defended.metrics,
    ap = verdict(result.attack),
    dp = verdict(result.defended)
  function metric(
    label: string,
    left: number | null,
    right: number | null,
    unit: '×' | 'pp',
    limit: number | undefined,
    context: string,
    hint = '',
    higherIsBetter = false,
  ) {
    const format = (v: number | null) => (v === null ? '—' : unit === '×' ? ratio(v) : pct(v))
    const delta = left !== null && right !== null ? (right - left) * (unit === 'pp' ? 100 : 1) : null
    const change =
      delta === null
        ? 'No defined ratio'
        : `<b>${delta > 0 ? '+' : ''}${delta.toFixed(2)}${unit === 'pp' ? ' pp' : '×'}</b> with defense`
    return `<article class="kpi"><h3>${label}${hint}</h3><div class="kpi-pair"><span class="${metricTone(left, limit, higherIsBetter)}">${format(left)}</span>${icon('arrow', 15)}<span class="${metricTone(right, limit, higherIsBetter, left)}">${format(right)}</span></div><div class="kpi-foot">${context ? `<span>${context}</span>` : ''}${change}</div></article>`
  }
  const hasYield = a.advantage !== null
  const minerPool = result.miners.some((m) => m.role !== 'Honest')
  const yieldLimit = hasYield && scenario !== 'stale-validator' ? activePolicy.max_copier_advantage : 1
  const captureLimit =
    scenario === 'sybil-flood' ? activePolicy.max_sybil_emission_share : a.captureEntitlement
  const capNote =
    scenario === 'sybil-flood' && captureLimit !== undefined ? ` · ${pct(captureLimit)} cap` : ''
  const retentionLimit = activePolicy.min_honest_miner_retention
  return (
    metric(
      hasYield
        ? scenario === 'stale-validator'
          ? 'Stale yield ratio'
          : 'Copier advantage'
        : 'Capture ratio',
      hasYield ? a.advantage : a.captureRatio,
      hasYield ? d.advantage : d.captureRatio,
      '×',
      yieldLimit,
      hasYield ? 'Relative to honest yield' : 'Relative to quality share',
      help(
        'Yield ratio',
        hasYield
          ? 'Dividends per unit of copier or stale stake divided by honest dividends per unit of stake.'
          : 'Mean of epoch payout-to-quality ratios when attacker quality is positive.',
      ),
    ) +
    metric(
      'Honest miner retention',
      a.retention,
      d.retention,
      'pp',
      retentionLimit,
      retentionLimit === undefined ? '' : `Policy floor ${pct(retentionLimit)}`,
      '',
      true,
    ) +
    metric(
      'Attacker capture',
      a.capture,
      d.capture,
      'pp',
      captureLimit,
      `vs ${pct(a.captureEntitlement)} ${minerPool ? 'quality' : 'stake'} share${capNote}`,
    ) +
    '<article class="kpi verdict-card"><h3>CI audit status</h3><div class="kpi-pair">' +
    badge(ap.verdict) +
    icon('arrow', 15) +
    badge(dp.verdict) +
    '</div><div class="kpi-foot">' +
    dp.checks.filter((c) => c.pass).length +
    ' / ' +
    dp.checks.length +
    ' defended checks pass</div></article>'
  )
}
export function badge(s: string) {
  return `<span class="badge ${s === 'PASS' ? 'pass' : 'fail'}">${icon(s === 'PASS' ? 'check' : 'close', 12)}${s}</span>`
}
function telemetry() {
  const r = result[variant].last,
    nv = result.validators.length
  return [...result.validators, ...result.miners].map((v, index) => {
    const val = index < nv,
      i = val ? index : index - nv,
      earn = (key: 'attack' | 'defended') =>
        (val ? result[key].last.validatorEmission : result[key].last.minerEmission)[i]
    return {
      ...v,
      priority: (v.role === 'Honest' ? 1000 : 0) + v.uid,
      trust: val ? r.validatorTrust[i] : r.trust[i],
      consensus: val ? null : r.consensus[i],
      bond: val ? r.validatorBondShare[i] : Math.max(...r.bonds.map((row) => row[i])),
      share: val ? r.dividends[i] : r.incentive[i],
      emission: (val ? r.validatorEmission : r.minerEmission)[i],
      delta: earn('defended') - earn('attack'),
    }
  })
}
function table() {
  const columns = [
    ['uid', 'UID'],
    ['role', 'Role'],
    ['stake', 'Stake τ'],
    ['trust', 'Trust'],
    ['consensus', 'Consensus'],
    ['bond', 'Bond share'],
    ['share', 'I / D'],
    ['emission', 'Emission τ'],
    ['delta', 'Δ τ'],
  ]
  const rows = telemetry().filter(
    (r) =>
      (group === 'All' || (group === 'Attackers' ? r.role !== 'Honest' : group === r.kind + 's')) &&
      (filter === 'all' || r.role === filter),
  )
  rows.sort((a, b) => {
    const k = sort as keyof typeof a,
      x = a[k] ?? -1,
      y = b[k] ?? -1
    return (typeof x === 'string' ? x.localeCompare(String(y)) : Number(x) - Number(y)) * (ascending ? 1 : -1)
  })
  return `<table><thead><tr>${columns
    .map(
      ([k, label]) =>
        '<th scope="col"><button data-sort="' +
        k +
        '">' +
        label +
        (sort === k ? (ascending ? ' ↑' : ' ↓') : '') +
        '</button></th>',
    )
    .join('')}</tr></thead><tbody>${rows
    .map((r) => {
      const cells = [
        '<b>#' + uid(r.uid) + '</b>',
        '<span class="role ' +
          (r.role === 'Honest' ? '' : 'adverse') +
          '">' +
          r.role +
          '</span> <small>' +
          r.kind +
          '</small>',
        r.stake.toFixed(1),
        r.trust.toFixed(3),
        r.consensus === null ? '—' : r.consensus.toFixed(3),
        pct(r.bond),
        pct(r.share),
        r.emission.toFixed(3),
        (r.delta > 0 ? '+' : '') + r.delta.toFixed(3),
      ]
      return (
        '<tr>' +
        cells
          .map(
            (v, j) =>
              '<td class="' +
              (j === 8 && r.delta !== 0 ? (r.delta < 0 ? 'delta-loss' : 'delta-gain') : '') +
              '" data-label="' +
              columns[j][1] +
              '">' +
              v +
              '</td>',
          )
          .join('') +
        '</tr>'
      )
    })
    .join('')}</tbody></table>`
}
function chartCaption() {
  return scenario === 'sybil-flood'
    ? 'Share of miner incentive earned by low-effort identities.'
    : scenario === 'validator-collusion'
      ? 'Share of miner incentive earned by ring affiliates.'
      : 'Dividends per τ staked, relative to honest validators.'
}
function content() {
  return `<header class="page-head"><h1>${scenarios[scenario].name}</h1><p>${scenarios[scenario].description}</p><div class="meta"><span>${icon('layers')}${result.validators.length} validators</span><span>${result.miners.length} miners</span><span>Seed ${params.seed}</span><span>${params.epochs} epochs</span></div></header><section class="kpi-grid" aria-label="Attack versus defended">${cards()}</section><section class="panel chart-panel"><div class="panel-heading"><div><h2>${scenarios[scenario].metric} by epoch</h2><p>${chartCaption()}</p></div><select id="smoothing" aria-label="Chart smoothing"><option value="mean" ${smooth ? 'selected' : ''}>5-epoch mean</option><option value="raw" ${!smooth ? 'selected' : ''}>Raw epochs</option></select></div><div class="legend"><span class="baseline">Honest baseline</span><span class="attack">Attack · Yuma2</span><span class="defended">Defended · ${params.liquid_alpha_enabled ? 'Yuma3' : 'Yuma2'}</span></div><div class="plot" id="plot"></div><div class="chart-foot"><span>${icon('layers', 14)}Stake threshold κ · ${result.attack.config.kappa.toFixed(2)} → ${params.kappa.toFixed(2)}</span><span>Epoch →</span></div></section><section class="panel telemetry"><div class="panel-heading"><div><h2>Per-UID telemetry</h2><p>Final epoch ${params.epochs} · Δ shows defended minus attack emission.</p></div><div class="filters"><div role="group" aria-label="Telemetry groups" class="segments">${['All', 'Attackers', 'Validators', 'Miners'].map((name) => `<button data-group="${name}" aria-pressed="${group === name}">${name}</button>`).join('')}</div><select id="variant" aria-label="Telemetry variant">${[
    'defended',
    'attack',
    'baseline',
  ]
    .map(
      (k) =>
        '<option ' +
        (k === variant ? 'selected' : '') +
        ' value="' +
        k +
        '">' +
        k[0].toUpperCase() +
        k.slice(1) +
        '</option>',
    )
    .join('')}</select><select id="role" aria-label="Filter by role"><option value="all">All roles</option>${[
    ...new Set([...result.validators, ...result.miners].map((v) => v.role)),
  ]
    .map((v) => '<option ' + (v === filter ? 'selected' : '') + '>' + v + '</option>')
    .join(
      '',
    )}</select></div></div><div id="uid-table">${table()}</div><div class="small-note">Bond share shows incentive-weighted ownership for validators and the largest holder for miners. I / D denotes incentive or dividend.</div></section>`
}
function redraw() {
  byId('lab-main').innerHTML = content()
  drawChart(byId('plot'), result, smooth)
}
export function lab(root: HTMLElement) {
  simulate()
  root.innerHTML = `<div class="workbench"><aside class="rail"><button class="rail-fold" aria-expanded="${open}">${icon('setup')} Experiment setup ${icon('down')}</button><div id="settings" class="${open ? 'expanded' : ''}">${controls()}</div></aside><main id="lab-main"></main></div><div class="export-bar"><span>${icon('file')} Reproduce this run</span><div><button data-export="json">${icon('download')}Download Audit JSON</button><button data-export="md">${icon('file')}Download Markdown CI Report</button><button data-export="cli">${icon('terminal')}Copy CLI Command</button></div></div>`
  const update = (rebuild = true) => {
    simulate()
    if (rebuild) byId('settings').innerHTML = controls()
    redraw()
  }
  root.oninput = (e) => {
    const el = e.target as HTMLInputElement
    if (el.type !== 'range') return
    const key = el.id as keyof Config
    let value = Number(el.value)
    if (key === 'alpha_low') value = Math.min(value, params.alpha_high)
    if (key === 'alpha_high') value = Math.max(value, params.alpha_low)
    params = config({ ...params, [key]: value })
    el.value = String(value)
    el.style.setProperty('--fill', ((value - Number(el.min)) / (Number(el.max) - Number(el.min))) * 100 + '%')
    el.closest('.control')!.querySelector('output')!.textContent =
      key === 'kappa' || key.startsWith('alpha')
        ? value.toFixed(2)
        : key === 'commit_reveal_lag'
          ? value + ' ep'
          : value.toLocaleString('en-US')
    update(false)
    const button = byId('apply-defense')
    button.setAttribute('aria-pressed', String(defenseOn()))
    button.innerHTML =
      icon(defenseOn() ? 'check' : 'shield') + (defenseOn() ? 'Defense applied' : 'Apply Recommended Defense')
  }
  root.onchange = (e) => {
    const el = e.target as HTMLSelectElement
    if (el.id === 'scenario') {
      scenario = el.value as ScenarioId
      params = presetConfig(scenario, 'vulnerable', params)
      group = 'All'
      filter = 'all'
      update()
    }
    if (el.id === 'smoothing') {
      smooth = el.value === 'mean'
      drawChart(byId('plot'), result, smooth)
    }
    if (el.id === 'variant' || el.id === 'role') {
      if (el.id === 'role') filter = el.value
      else variant = el.value as typeof variant
      byId('uid-table').innerHTML = table()
    }
  }
  root.onclick = (e) => {
    const b = (e.target as Element).closest('button')
    if (!b) return
    if (b.classList.contains('rail-fold')) {
      open = !open
      b.setAttribute('aria-expanded', String(open))
      byId('settings').classList.toggle('expanded', open)
    }
    if (b.id === 'reset') {
      params = presetConfig(scenario, 'recommended')
      update()
    }
    if (b.id === 'liquid_alpha_enabled') {
      params = config({ ...params, liquid_alpha_enabled: !params.liquid_alpha_enabled })
      update()
    }
    if (b.id === 'apply-defense') {
      params = presetConfig(scenario, defenseOn() ? 'vulnerable' : 'recommended', params)
      update()
    }
    if (b.dataset.group) {
      group = b.dataset.group
      filter = 'all'
      const role = byId('role') as HTMLSelectElement
      role.value = filter
      root
        .querySelectorAll<HTMLButtonElement>('[data-group]')
        .forEach((pill) => pill.setAttribute('aria-pressed', String(pill === b)))
      byId('uid-table').innerHTML = table()
    }
    if (b.dataset.sort) {
      ascending = sort === b.dataset.sort ? !ascending : true
      sort = b.dataset.sort
      byId('uid-table').innerHTML = table()
    }
    if (b.dataset.export) {
      const report = simulationReport(result, activePolicy)
      if (b.dataset.export === 'cli') void copy(command(scenario, params, activePolicy))
      else if (b.dataset.export === 'md') save(scenario + '.md', simulationMarkdown(report), 'text/markdown')
      else save(scenario + '.json', JSON.stringify(report, null, 2) + '\n', 'application/json')
    }
  }
  redraw()
}
export function resizeLab() {
  const host = document.getElementById('plot')
  if (host && result) drawChart(host, result, smooth)
}
