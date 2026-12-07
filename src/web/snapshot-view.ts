import exportScript from '../../examples/export-metagraph.py?raw'
import sn1 from '../../examples/snapshots/sn1-text-prompting.json' with { type: 'json' }
import sn19 from '../../examples/snapshots/sn19-vision-inference.json' with { type: 'json' }
import { analyzeSnapshot, parseSnapshot } from '../engine/snapshot.js'
import { icon, pct, uid, esc, slider, save, copy, metricTone, foldSettings } from './ui.js'
import { normalize } from '../engine/yuma.js'

let current = parseSnapshot(sn1),
  selection = 'sn1',
  source = 'SN1 · Text prompting',
  injected = 0.15,
  error = ''
export function snapshotView(root: HTMLElement) {
  const expanded = Boolean(root.querySelector('.aux-settings.expanded'))
  const report = analyzeSnapshot(current, injected),
    data = report.injection
  const bridge = `<details class="sdk-bridge"><summary>Export from live Bittensor subnet${icon('down', 14)}</summary><div><p>Install <code>bittensor==10.5.0</code>. Set your netuid and choose <code>finney</code> or <code>test</code>. Save Python’s stdout as <code>metagraph.json</code> and upload it here.</p><pre><code>${esc(exportScript.trimEnd())}</code></pre><button id="copy-bridge">${icon('copy', 14)} Copy Python</button></div></details>`
  const sidebar = `<div class="rail-title">${icon('snapshot', 18)}<h2>Snapshot source</h2></div><div class="rail-block"><label class="label" for="snapshot-select">Bundled metagraph</label><select id="snapshot-select">${[
    ['sn1', 'SN1 · Text prompting'],
    ['sn19', 'SN19 · Vision inference'],
    ...(selection === 'file' ? [['file', source]] : []),
  ]
    .map(
      ([k, v]) =>
        '<option value="' + k + '" ' + (selection === k ? 'selected' : '') + '>' + esc(v) + '</option>',
    )
    .join(
      '',
    )}</select><p class="caption">Anonymized, synthetic fixtures in metagraph format.</p><label class="drop" id="drop">${icon('upload', 24)}<strong>Upload metagraph JSON</strong><span>Choose a file or drop it here</span><input type="file" id="snapshot-file" accept=".json,application/json"></label>${error ? '<p class="error" role="alert">' + esc(error) + '</p>' : ''}</div>${bridge}<div class="rail-block"><div class="group-title"><strong>Copier injection</strong></div>${slider('injected', 'Injected stake', injected, 0.01, 0.45, 0.01, pct(injected))}<p class="caption">Share of active validator stake after adding one simulated copier.</p></div>`
  const cards = [
    ['Nakamoto coefficient', String(report.nakamoto), 'UIDs for a strict majority'],
    ['Stake Gini', report.gini.toFixed(3), 'Across all registered UIDs'],
    ['Largest holder', pct(report.topShare), 'Share of total subnet stake'],
    [
      'Active validator stake',
      report.holders
        .filter((h) => report.validators.includes(current.uids.indexOf(h.uid)))
        .reduce((s, v) => s + v.stake, 0)
        .toLocaleString('en-US') + ' τ',
      report.validatorCount + ' validators with stake',
    ],
  ]
  const bars = report.holders
    .slice(0, 8)
    .map(
      (v, i) =>
        `<div class="bar-row"><span>#${uid(v.uid)}</span><div><i style="width:${(report.topShare ? v.share / report.topShare : 0) * 100}%;opacity:${Math.max(0.38, 1 - i * 0.075)}"></i></div><b>${pct(v.share)}</b></div>`,
    )
    .join('')
  const heatRows = report.validators.slice(0, 8),
    heatCols = report.targets.slice(0, 18)
  const heat = heatRows
    .map((i) => {
      const row = normalize(current.weights[i]),
        peak = Math.max(...row)
      return `<div class="heat-row" style="--cols:${Math.max(1, heatCols.length)}"><b>#${uid(current.uids[i])}</b>${heatCols
        .map(
          (j) =>
            '<span title="UID ' +
            current.uids[i] +
            ' → ' +
            current.uids[j] +
            ': ' +
            pct(row[j]) +
            '" style="--shade:' +
            (peak ? row[j] / peak : 0) +
            '"></span>',
        )
        .join('')}</div>`
    })
    .join('')
  root.innerHTML = `<div class="workbench"><aside class="rail">${sidebar}</aside><main><header class="page-head"><h1>Stake concentration</h1><p>Inspect validator ownership and replay a copier on the observed weight graph.</p><div class="meta"><span>${esc(source)}</span><span>Block ${report.block.toLocaleString('en-US')}</span><span>${report.uidCount} UIDs</span></div></header><section class="kpi-grid snapshot-kpis">${cards
    .map(
      ([title, v, detail]) =>
        '<article class="kpi"><h3>' +
        title +
        '</h3><strong class="big-num">' +
        v +
        '</strong><div class="kpi-foot">' +
        detail +
        '</div></article>',
    )
    .join(
      '',
    )}</section><div class="snap-charts"><section class="panel"><div class="panel-heading"><div><h2>Stake by UID</h2><p>Largest ${Math.min(8, report.uidCount)} holders · share of total stake</p></div></div><div class="bars">${bars}</div></section><section class="panel"><div class="panel-heading"><div><h2>Weight matrix</h2><p>Validator rows × miner destinations</p></div></div><div class="heat">${heat || '<p>No active weight edges.</p>'}</div><div class="heat-key"><span>Lower</span><i></i><span>Higher</span></div><div class="small-note">${heatRows.length} of ${report.validators.length} rows · ${heatCols.length} of ${report.targets.length} destinations · row-relative intensity</div></section></div><section class="panel injection"><div class="panel-heading"><div><h2>Copier injection</h2><p>Mean validator dividend share in a controlled 16-epoch replay.</p></div>${icon('lab', 23)}</div>${
    data
      ? '<div class="injection-values"><div><span>Injected stake</span><b>' +
        pct(injected) +
        '</b></div><div><span>Classic Yuma2</span><b class="' +
        metricTone(data.attack, injected, false) +
        '">' +
        pct(data.attack) +
        '</b></div><div><span>Liquid Alpha + lag</span><b class="' +
        metricTone(data.defended, injected, false, data.attack) +
        '">' +
        pct(data.defended) +
        '</b></div></div><p class="small-note">At epoch 7, the replay shifts evaluation weight toward UID ' +
        uid(data.shockedUid) +
        '. The original block supplies the starting topology.</p>'
      : '<div class="small-note">No positive-stake outgoing edges available for replay.</div>'
  }</section><section class="recommend"><h2>${icon('shield', 18)} Hardening recommendation</h2>${report.recommendations.map((r) => '<p>' + esc(r) + '</p>').join('')}</section></main></div><div class="export-bar"><span>${icon('file')} Snapshot analysis</span><div><button id="snapshot-download">${icon('download')}Download Audit JSON</button></div></div>`
  const rail = root.querySelector('.rail')!
  rail.appendChild(root.querySelector('.recommend')!)
  foldSettings(root, expanded)
  async function upload(file: File) {
    try {
      const s = parseSnapshot(JSON.parse(await file.text()))
      current = s
      selection = 'file'
      source = file.name
      error = ''
    } catch (e) {
      error = e instanceof Error ? e.message : 'Invalid JSON'
    }
    if (document.getElementById('snapshot-select')) snapshotView(root)
  }
  const drop = root.querySelector<HTMLElement>('#drop')!
  drop.ondragover = (e) => {
    e.preventDefault()
    drop.classList.add('drag')
  }
  drop.ondragleave = () => drop.classList.remove('drag')
  drop.ondrop = (e) => {
    e.preventDefault()
    const f = e.dataTransfer?.files[0]
    if (f) void upload(f)
  }
  root.onchange = (e) => {
    const el = e.target as HTMLInputElement
    if (el.id === 'snapshot-file' && el.files?.[0]) void upload(el.files[0])
    if (el.id === 'snapshot-select') {
      selection = el.value
      source = selection === 'sn1' ? 'SN1 · Text prompting' : 'SN19 · Vision inference'
      current = parseSnapshot(selection === 'sn1' ? sn1 : sn19)
      error = ''
      snapshotView(root)
    }
  }
  root.oninput = (e) => {
    const el = e.target as HTMLInputElement
    if (el.id === 'injected') {
      injected = Number(el.value)
      // Keep the active slider mounted while updating the experiment.
      const analysis = analyzeSnapshot(current, injected),
        next = analysis.injection
      el.previousElementSibling!.querySelector('output')!.textContent = pct(injected)
      el.style.setProperty('--fill', ((injected - 0.01) / 0.44) * 100 + '%')
      if (next) {
        const values = root.querySelectorAll('.injection-values b')
        ;[injected, next.attack, next.defended].forEach((v, i) => (values[i].textContent = pct(v)))
        values[1].className = metricTone(next.attack, injected, false)
        values[2].className = metricTone(next.defended, injected, false, next.attack)
        root.querySelector('.recommend p')!.textContent = analysis.recommendations[0]
      }
    }
  }
  root.onclick = (e) => {
    if ((e.target as Element).closest('#copy-bridge')) void copy(exportScript)
    if ((e.target as Element).closest('#snapshot-download'))
      save(
        'sn' + report.netuid + '-audit.json',
        JSON.stringify(analyzeSnapshot(current, injected), null, 2) + '\n',
        'application/json',
      )
  }
}
