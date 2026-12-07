import './frontier.css'
import { kappas, lags, sweep, type FrontierCell } from '../engine/frontier.js'
import { scenarios } from '../engine/scenarios.js'
import { scenario, params, activePolicy, applyFrontier } from './lab.js'
import { icon, pct, ratio, foldSettings } from './ui.js'

function detail(c: FrontierCell) {
  return `κ = ${c.kappa.toFixed(2)}, Lag = ${c.lag} ep · Copier ${ratio(c.copierAdvantage)} · Capture ${pct(c.attackerCapture)} · Retention ${pct(c.honestMinerRetention)} · ${c.policyPass ? 'PASS' : 'FAIL'}`
}

export function frontierView(root: HTMLElement) {
  let liquid = params.liquid_alpha_enabled
  function render() {
    const expanded = Boolean(root.querySelector('.aux-settings.expanded'))
    const start = performance.now()
    const grid = sweep(scenario, { ...params, liquid_alpha_enabled: liquid }, activePolicy)
    const elapsed = performance.now() - start
    const best = grid.recommended
    const safe = grid.cells.filter((c) => c.policyPass).length
    const rows = kappas
      .map(
        (k, i) =>
          `<b class="axis-tick">${k.toFixed(2)}</b>` +
          grid.cells
            .slice(i * lags.length, (i + 1) * lags.length)
            .map((c, j) => {
              const selected = c.kappa === params.kappa && c.lag === params.commit_reveal_lag
              return `<button class="front-cell ${c.policyPass ? 'safe' : 'unsafe'}" data-cell="${i * lags.length + j}" aria-describedby="front-tip" aria-current="${selected}" aria-label="${detail(c)}${c === best ? ' · Recommended' : ''}">${c === best ? '<i aria-hidden="true">★</i>' : ''}${c.policyPass ? 'PASS' : 'FAIL'}</button>`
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
        scenario === 'weight-copying' || scenario === 'custom-lab',
      ],
      [
        'Sybil share',
        activePolicy.max_sybil_emission_share === undefined
          ? null
          : '≤ ' + pct(activePolicy.max_sybil_emission_share),
        scenario === 'sybil-flood',
      ],
      [
        'Miner retention',
        activePolicy.min_honest_miner_retention === undefined
          ? null
          : '≥ ' + pct(activePolicy.min_honest_miner_retention),
        true,
      ],
    ].filter(([, v, applies]) => v && applies)
    root.innerHTML = `<div class="workbench frontier"><aside class="rail"><div class="rail-title">${icon('frontier', 18)}<h2>Sweep settings</h2></div>
      <div class="rail-block"><span class="label">Active scenario</span><strong>${scenarios[scenario].name}</strong><a class="front-link" href="#lab">Edit in lab →</a></div>
      <div class="rail-block"><strong>Policy checks</strong><dl class="front-stats">${ruleRows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl><a class="front-link" href="#ci">Edit policy →</a></div>
      <section class="recommend"><h2>${icon('shield')} Recommended cell</h2>${
        best
          ? `<strong class="front-pair">κ ${best.kappa.toFixed(2)} <small>·</small> ${best.lag} ep</strong><p>Shortest passing lag, then κ closest to 0.50.</p>
      <dl class="front-stats"><div><dt>Mean copier yield</dt><dd>${ratio(best.copierAdvantage)}</dd></div><div><dt>Attacker capture</dt><dd>${pct(best.attackerCapture)}</dd></div><div><dt>Miner retention</dt><dd>${pct(best.honestMinerRetention)}</dd></div></dl><button id="apply-best">Apply to lab →</button>`
          : '<p>No cell meets the active policy.</p>'
      }</section></aside>
      <main><header class="page-head"><h1>Safety frontier</h1><p>Find the lowest reveal lag that protects honest payouts at a given stake threshold.</p><div class="meta"><span>${scenarios[scenario].name}</span><span>Seed ${params.seed}</span><span>${grid.config.epochs}-epoch sweep</span></div></header>
      <section class="panel front-panel"><div class="panel-heading"><div><h2>κ × Commit-Reveal Lag</h2><p>Choose a cell to apply its settings to the ${params.epochs}-epoch lab.</p></div><button id="compare-alpha" aria-label="Compare Liquid Alpha ON vs OFF" role="switch" aria-checked="${liquid}">Liquid Alpha <b>${liquid ? 'ON' : 'OFF'}</b></button></div>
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
      applyFrontier(c.kappa, c.lag, liquid)
      location.hash = 'lab'
    }
    const bestButton = root.querySelector<HTMLButtonElement>('#apply-best')
    if (bestButton && best) bestButton.onclick = () => apply(best)
    root.querySelector<HTMLButtonElement>('#compare-alpha')!.onclick = () => {
      liquid = !liquid
      render()
      root.querySelector<HTMLButtonElement>('#compare-alpha')!.focus({ preventScroll: true })
    }
  }
  render()
}
