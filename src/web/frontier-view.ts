import './frontier.css'
import {
  cellTelemetry,
  combinedName,
  kappas,
  lags,
  sweep,
  type FrontierCell,
  type FrontierScenario,
} from '../engine/frontier.js'
import { scenarioIds, scenarios } from '../engine/scenarios.js'
import { params, activePolicy, applyFrontier } from './lab.js'
import { icon, pct, ratio, foldSettings } from './ui.js'

function detail(c: FrontierCell) {
  const pair = `κ = ${c.kappa.toFixed(2)}, Lag = ${c.lag} ep`
  const verdict = c.policyPass ? 'PASS' : 'FAIL'
  if ('scenarios' in c) {
    const failed = c.scenarios.filter((s) => !s.policyPass).map((s) => scenarios[s.scenario].name)
    return `${pair} · ${verdict} · ${c.passedScenarios}/${c.scenarios.length} scenarios pass${failed.length ? ' · Failed: ' + failed.join(', ') : ''}`
  }
  return `${pair} · Copier ${ratio(c.copierAdvantage)} · Capture ${pct(c.attackerCapture)} · Retention ${pct(c.honestMinerRetention)} · ${verdict}`
}

export function frontierView(root: HTMLElement) {
  let scenario: FrontierScenario = 'all'
  let liquid = params.liquid_alpha_enabled
  function render() {
    const expanded = Boolean(root.querySelector('.aux-settings.expanded'))
    const start = performance.now()
    const grid = sweep(scenario, { ...params, liquid_alpha_enabled: liquid }, activePolicy)
    const elapsed = performance.now() - start
    const best = grid.recommended
    const safe = grid.cells.filter((c) => c.policyPass).length
    const name = scenario === 'all' ? combinedName : scenarios[scenario].name
    const copying = scenario === 'weight-copying' || scenario === 'custom-lab'
    const telemetry = grid.cells.map((c) => cellTelemetry(scenario, c))
    const rows = kappas
      .map(
        (k, i) =>
          `<b class="axis-tick">${k.toFixed(2)}</b>` +
          grid.cells
            .slice(i * lags.length, (i + 1) * lags.length)
            .map((c, j) => {
              const selected = c.kappa === params.kappa && c.lag === params.commit_reveal_lag
              const index = i * lags.length + j
              return `<button class="front-cell ${c.policyPass ? 'safe' : 'unsafe'}" data-cell="${index}" aria-describedby="front-tip" aria-current="${selected}" aria-label="${detail(c)}${c === best ? ' · Recommended' : ''}">${c === best ? '<i aria-hidden="true">★</i>' : ''}<span>${c.policyPass ? 'PASS' : 'FAIL'}</span><small>${telemetry[index].value}</small></button>`
            })
            .join(''),
      )
      .join('')
    const ruleRows = [
      [
        'Copier yield',
        activePolicy.max_copier_advantage === undefined
          ? null
          : '≤ ' + ratio(activePolicy.max_copier_advantage),
        scenario === 'all' || copying,
      ],
      [
        'Sybil share',
        activePolicy.max_sybil_emission_share === undefined
          ? null
          : '≤ ' + pct(activePolicy.max_sybil_emission_share),
        scenario === 'all' || scenario === 'sybil-flood',
      ],
      [
        'Miner retention',
        activePolicy.min_honest_miner_retention === undefined
          ? null
          : '≥ ' + pct(activePolicy.min_honest_miner_retention),
        true,
      ],
    ].filter(([, v, applies]) => v && applies)
    const stats = !best
      ? []
      : 'scenarios' in best
        ? [
            ['Scenarios passing', `${best.passedScenarios}/${best.scenarios.length}`],
            ['Lowest miner retention', pct(Math.min(...best.scenarios.map((s) => s.honestMinerRetention)))],
          ]
        : [
            ['Mean copier yield', ratio(best.copierAdvantage)],
            ['Attacker capture', pct(best.attackerCapture)],
            ['Miner retention', pct(best.honestMinerRetention)],
          ]
    root.innerHTML = `<div class="workbench frontier"><aside class="rail"><div class="rail-title">${icon('frontier', 18)}<h2>Sweep settings</h2></div>
      <div class="rail-block"><label class="label" for="front-scenario">Sweep scenario</label><select id="front-scenario"><option value="all">${combinedName}</option>${scenarioIds.map((id) => `<option value="${id}" ${scenario === id ? 'selected' : ''}>${scenarios[id].name}</option>`).join('')}</select><a class="front-link" href="#lab">Edit in lab →</a></div>
      <div class="rail-block"><strong>Policy checks</strong><dl class="front-stats">${ruleRows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><a class="front-link" href="#ci">Edit policy →</a></div>
      <section class="recommend"><h2>${icon('shield')} Recommended cell</h2>${
        best
          ? `<strong class="front-pair">κ ${best.kappa.toFixed(2)} <small>·</small> ${best.lag} ep</strong><p>Shortest passing lag, then ${scenario === 'all' ? 'highest stake threshold' : 'κ closest to 0.50'}.</p>
      <dl class="front-stats">${stats.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><button id="apply-best">Apply to lab →</button>`
          : '<p>No cell meets the active policy.</p>'
      }</section></aside>
      <main><header class="page-head"><h1>Safety frontier</h1><p>${scenario === 'all' ? 'A cell passes when all five scenarios meet the active policy.' : 'Find the shortest reveal lag that meets the active policy.'}</p><div class="meta"><span>${name}</span><span>Seed ${params.seed}</span><span>${grid.config.epochs}-epoch sweep</span></div></header>
      <section class="panel front-panel"><div class="panel-heading"><div><h2>κ × Commit-Reveal Lag</h2><p>${telemetry[0].label} per cell · Select to apply to the ${params.epochs}-epoch lab.</p></div><button id="compare-alpha" aria-label="Compare Liquid Alpha ON vs OFF" role="switch" aria-checked="${liquid}">Liquid Alpha <b>${liquid ? 'ON' : 'OFF'}</b></button></div>
      <div class="front-axis">Commit-reveal lag <span>(epochs)</span></div><div class="front-grid" role="group" aria-label="Safety frontier cells"><b class="axis-tick" title="Stake threshold">κ</b>${lags.map((l) => `<b class="axis-tick">${l}</b>`).join('')}${rows}</div>
      <div class="front-caption"><strong>${safe} / 48 pass</strong><span>▣ Current · ★ Recommended</span></div><div class="front-tip" id="front-tip" role="tooltip" hidden></div></section></main></div>`
    root.dataset.sweepMs = String(elapsed)
    foldSettings(root, expanded)
    const tip = root.querySelector<HTMLElement>('.front-tip')!
    for (const b of root.querySelectorAll<HTMLButtonElement>('[data-cell]')) {
      const c = grid.cells[Number(b.dataset.cell)]
      function show() {
        tip.textContent = detail(c)
        tip.hidden = false
        const rect = b.getBoundingClientRect(),
          box = tip.getBoundingClientRect()
        tip.style.left =
          Math.max(8, Math.min(innerWidth - box.width - 8, rect.left + (rect.width - box.width) / 2)) + 'px'
        tip.style.top = (rect.top > box.height + 10 ? rect.top - box.height - 6 : rect.bottom + 6) + 'px'
      }
      b.onpointerenter = b.onfocus = show
      b.onpointerleave = b.onblur = () => {
        tip.hidden = true
      }
      b.onkeydown = (e) => {
        if (e.key === 'Escape') tip.hidden = true
      }
      b.onclick = () => apply(c)
    }
    function apply(c: FrontierCell) {
      applyFrontier(c.kappa, c.lag, liquid, scenario === 'all' ? undefined : scenario)
      location.hash = 'lab'
    }
    const bestButton = root.querySelector<HTMLButtonElement>('#apply-best')
    if (bestButton && best) bestButton.onclick = () => apply(best)
    root.querySelector<HTMLSelectElement>('#front-scenario')!.onchange = (event) => {
      scenario = (event.currentTarget as HTMLSelectElement).value as FrontierScenario
      render()
      root.querySelector<HTMLSelectElement>('#front-scenario')!.focus({ preventScroll: true })
    }
    root.querySelector<HTMLButtonElement>('#compare-alpha')!.onclick = () => {
      liquid = !liquid
      render()
      root.querySelector<HTMLButtonElement>('#compare-alpha')!.focus({ preventScroll: true })
    }
  }
  render()
}
