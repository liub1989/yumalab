import workflow from '../../.github/workflows/yumalab-audit.yml?raw'
import { compare, scenarios, scenarioIds, type ScenarioId, type Metrics } from '../engine/scenarios.js'
import { evaluate, starterPolicy } from '../engine/audit.js'
import { activePolicy, params, setPolicy, badge } from './lab.js'
import { icon, slider, pct, ratio, esc, copy, foldSettings } from './ui.js'

type Rule = keyof typeof starterPolicy
let cacheKey = '',
  screen = 'policy'
let suite: { id: ScenarioId; m: Metrics }[] = []
const yaml = () =>
  Object.entries(activePolicy)
    .map(([k, v]) => k + ': ' + v)
    .join('\n') + '\n'
const rules: [Rule, string, number, number][] = [
  ['max_copier_advantage', 'Maximum copier advantage', 0, 2],
  ['max_sybil_emission_share', 'Maximum Sybil share', 0, 1],
  ['min_honest_miner_retention', 'Minimum miner retention', 0, 1],
]
const spec = [
  [
    'Stake-supported clipping',
    'Cⱼ = max { w : Σᵢ Ŝᵢ · 𝟙[Wᵢⱼ ≥ w] ≥ κ }',
    'Every row of weights and the validator stake vector are normalized before ranking.',
  ],
  [
    'Rank, trust & incentive',
    'W̄ᵢⱼ = min(Wᵢⱼ, Cⱼ) ··· I = norm(R)',
    'Prerank P = ŜᵀW, rank R = ŜᵀW̄, trust T = R/P. The displayed consensus sigmoid is σ(10(T − κ)).',
  ],
  [
    'Classic bond EMA',
    'B′ = colnorm((1 − α) B + α ΔB)',
    'ΔB is the column-normalized stake-weighted clipped matrix. The update rate is 1 − bonds_moving_avg / 1,000,000.',
  ],
  [
    'Liquid Alpha',
    'αᵢⱼ = low + (high − low) σ(s(d − ½)/100)',
    'Buy gaps use max(W̄ − C, 0), sell gaps use B − W̄. Blend raw weights with prior raw bonds, then normalize columns for payout.',
  ],
  [
    'Dividends & emission',
    'D = norm(B′ I) ··· E = (0.41 I, 0.41 D, 0.18) × τ',
    'Liquid dividends multiply each normalized bond return by validator stake before normalizing. Commit-reveal observers see epoch t − 1 − L.',
  ],
]
function code() {
  const value = screen === 'policy' ? yaml() : workflow
  return `<div class="code-tabs"><button data-code="policy" aria-pressed="${screen === 'policy'}">policy.yaml</button><button data-code="workflow" aria-pressed="${screen === 'workflow'}">GitHub Actions</button><button class="copy-code" id="copy-code">${icon('copy', 14)} Copy</button></div><pre class="codeview"><code>${value
    .trimEnd()
    .split('\n')
    .map((line, i) => '<span><i>' + String(i + 1).padStart(2, '0') + '</i>' + esc(line) + '</span>')
    .join('')}</code></pre>`
}
function preview() {
  const cases = suite.map((row) => ({ ...row, ...evaluate(row.id, row.m, activePolicy) })),
    passed = cases.filter((r) => r.verdict === 'PASS').length
  return `<div class="panel-heading"><div><h2>Scenario checks</h2><p>Defended parameters · ${params.epochs} epochs per scenario</p></div><div class="suite-status">${badge(passed === cases.length ? 'PASS' : 'FAIL')} <b>${passed} / ${cases.length}</b></div></div><div class="check-rows">${cases
    .map(
      (r) =>
        '<div class="check-row"><div><strong>' +
        scenarios[r.id].name +
        '</strong><span>' +
        r.checks
          .map((c) =>
            c.name === 'max_copier_advantage'
              ? 'Copier ' + ratio(c.actual)
              : c.name === 'max_sybil_emission_share'
                ? 'Sybil ' + pct(c.actual)
                : 'Retention ' + pct(c.actual),
          )
          .join(' · ') +
        '</span></div>' +
        badge(r.verdict) +
        '</div>',
    )
    .join('')}</div>`
}
export function ciView(root: HTMLElement) {
  const key = JSON.stringify(params)
  if (key !== cacheKey) {
    suite = scenarioIds.map((id) => ({ id, m: compare(id, params).defended.metrics }))
    cacheKey = key
  }
  root.innerHTML = `<div class="workbench"><aside class="rail"><div class="rail-title">${icon('setup', 18)}<h2>Policy thresholds</h2></div><div class="rail-block"><p class="intro-copy">Set the limits your subnet must satisfy before deployment.</p>${rules
    .map(([k, label, min, max]) =>
      slider(
        k,
        label,
        activePolicy[k]!,
        min,
        max,
        0.01,
        k === 'max_copier_advantage' ? ratio(activePolicy[k]!) : pct(activePolicy[k]!),
      ),
    )
    .join(
      '',
    )}</div><div class="rail-block"><div class="group-title"><strong>Exit codes</strong></div><div class="exit-line"><b>0</b> All checks pass</div><div class="exit-line"><b>1</b> Policy violation</div><div class="exit-line"><b>2</b> Invalid input</div></div></aside><main><header class="page-head"><h1>Policy workbench</h1><p>Turn simulated incentive outcomes into repeatable build checks.</p><div class="meta"><span>${icon('shield')} 3 threshold rules</span><span>5 scenarios</span><span>Seed ${params.seed}</span></div></header><div class="ci-grid"><section class="panel" id="policy-preview">${preview()}</section><section class="panel config-panel"><div class="panel-heading"><div><h2>CI configuration</h2><p>Use these thresholds in the audit CLI.</p></div>${icon('terminal', 20)}</div><div id="ci-code">${code()}</div><div class="run-cmd"><span>Run locally</span><code>yumalab audit --policy policy.yaml</code></div></section></div><section class="panel math-panel"><div class="panel-heading"><div><h2>Consensus reference</h2><p>Equations used by the browser and CLI.</p></div>${icon('code', 21)}</div>${spec
    .map(
      ([title, eq, note], i) =>
        '<details ' +
        (i === 0 ? 'open' : '') +
        '><summary>' +
        title +
        icon('down', 14) +
        '</summary><div><code>' +
        eq +
        '</code><p>' +
        note +
        '</p></div></details>',
    )
    .join('')}</section></main></div>`
  foldSettings(root)
  root.onchange = null
  root.oninput = (e) => {
    const el = e.target as HTMLInputElement,
      k = el.id as Rule
    if (!Object.hasOwn(starterPolicy, k)) return
    const v = Number(el.value)
    setPolicy({ ...activePolicy, [k]: v })
    el.previousElementSibling!.querySelector('output')!.textContent =
      k === 'max_copier_advantage' ? ratio(v) : pct(v)
    el.style.setProperty('--fill', (v / Number(el.max)) * 100 + '%')
    root.querySelector('#policy-preview')!.innerHTML = preview()
    root.querySelector('#ci-code')!.innerHTML = code()
  }
  root.onclick = (e) => {
    const b = (e.target as Element).closest('button')
    if (b?.dataset.code) {
      screen = b.dataset.code
      root.querySelector('#ci-code')!.innerHTML = code()
    }
    if (b?.id === 'copy-code') void copy(screen === 'policy' ? yaml() : workflow)
  }
}
