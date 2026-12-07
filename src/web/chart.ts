import { scenarios, seriesValue, type Comparison } from '../engine/scenarios.js'
import { pct, ratio } from './ui.js'
const variants = ['baseline', 'attack', 'defended'] as const
export const colors = { baseline: '#1D4ED8', attack: '#DC2626', defended: '#059669' }
export function drawChart(host: HTMLElement, report: Comparison, smooth: boolean) {
  const width = Math.max(230, host.clientWidth),
    height = width < 500 ? 168 : matchMedia('(min-width: 1051px) and (max-height: 820px)').matches ? 142 : 160
  const left = width < 500 ? 52 : 44,
    right = 13,
    top = 23,
    bottom = 28,
    plotW = width - left - right,
    plotH = height - top - bottom
  const n = report.attack.series.length,
    fractional = ['validator-collusion', 'sybil-flood'].includes(report.scenario)
  const display = (v: number) => (fractional ? pct(v) : ratio(v))
  const values = variants.map((key) => {
    const arr = report[key].series.map((m) => seriesValue(report.scenario, m))
    return arr.map((v, i) =>
      smooth ? arr.slice(Math.max(0, i - 4), i + 1).reduce((a, b) => a + b, 0) / Math.min(5, i + 1) : v,
    )
  })
  const min = Math.min(...values.flat()),
    max = Math.max(...values.flat())
  const span = Math.max(fractional ? 0.04 : 0.12, max - min),
    magnitude = 10 ** Math.floor(Math.log10(span / 3))
  const step = ([1, 2, 2.5, 5, 10].find((s) => s * magnitude >= span / 4) ?? 10) * magnitude
  const low = Math.max(0, Math.floor(min / step) * step),
    high = Math.max(low + step, Math.ceil(max / step) * step)
  const x = (i: number) => left + (n === 1 ? 0.5 : i / (n - 1)) * plotW
  const y = (v: number) => top + ((high - v) / (high - low)) * plotH
  const line = (arr: number[]) =>
    arr.map((v, i) => (i ? 'L' : 'M') + x(i).toFixed(2) + ',' + y(v).toFixed(2)).join(' ')
  let grid = ''
  for (let v = low; v <= high + step / 100; v += step)
    grid += `<line class="gridline" x1="${left}" x2="${width - right}" y1="${y(v)}" y2="${y(v)}"/><text x="${left - 8}" y="${y(v) + 4}" text-anchor="end">${fractional ? (100 * v).toFixed(step < 0.01 ? 1 : 0) + '%' : String(Number(v.toFixed(3))) + '×'}</text>`
  const stride = Math.max(1, Math.ceil(n / 6))
  const ticks = new Set([
    0,
    ...Array.from({ length: Math.floor(n / stride) }, (_, i) => (i + 1) * stride - 1).filter(
      (i) => i <= n - 1 - stride / 2,
    ),
    n - 1,
  ])
  for (const i of ticks) grid += `<text x="${x(i)}" y="${height - 6}" text-anchor="middle">${i + 1}</text>`
  const event =
    n >= 15
      ? `<line class="eventline" x1="${x(14)}" x2="${x(14)}" y1="15" y2="${top + plotH}"/><text x="${Math.min(width - 108, x(14) + 5)}" y="12">${scenarios[report.scenario].event} · E15</text>`
      : ''
  const gap = `<path d="${line(values[1])} ${values[2]
    .map((_, i) => {
      const j = n - i - 1
      return 'L' + x(j).toFixed(2) + ',' + y(values[2][j]).toFixed(2)
    })
    .join(' ')} Z" fill="#edf3f8"/>`
  const paths = values
    .map(
      (arr, i) =>
        `<path d="${line(arr)}" fill="none" stroke="${colors[variants[i]]}" stroke-width="${i ? 2.3 : 1.5}" ${i ? '' : 'stroke-dasharray="4 4"'} stroke-linecap="round" stroke-linejoin="round"/>${
          n === 1
            ? '<circle cx="' + x(0) + '" cy="' + y(arr[0]) + '" r="3" fill="' + colors[variants[i]] + '"/>'
            : ''
        }`,
    )
    .join('')
  host.innerHTML = `<svg tabindex="0" role="img" aria-label="Epoch series for honest baseline, attack and defended. Use arrow keys to inspect." viewBox="0 0 ${width} ${height}">${gap}${grid}${event}${paths}<line class="cross" visibility="hidden" y1="${top}" y2="${top + plotH}"/></svg><div class="plot-tip" hidden></div>`
  const svg = host.querySelector('svg')!,
    cross = host.querySelector('.cross')!,
    tip = host.querySelector<HTMLElement>('.plot-tip')!
  let current = n - 1
  function show(i: number) {
    current = Math.min(n - 1, Math.max(0, i))
    tip.hidden = false
    tip.innerHTML = `<strong>Epoch ${current + 1}</strong>${variants
      .map((k, j) => '<span class="' + k + '">' + k + ' <b>' + display(values[j][current]) + '</b></span>')
      .join('')}`
    tip.style.left = Math.max(2, Math.min(width - 152, x(current) + 10)) + 'px'
    cross.setAttribute('x1', String(x(current)))
    cross.setAttribute('x2', String(x(current)))
    cross.setAttribute('visibility', 'visible')
  }
  function hide() {
    tip.hidden = true
    cross.setAttribute('visibility', 'hidden')
  }
  svg.onpointermove = (e) =>
    show(Math.round(((e.clientX - svg.getBoundingClientRect().left - left) / plotW) * (n - 1)))
  svg.onpointerleave = hide
  svg.onfocus = () => show(current)
  svg.onblur = hide
  svg.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      show(current + (e.key === 'ArrowLeft' ? -1 : 1))
    }
  }
}
