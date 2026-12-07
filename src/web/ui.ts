const paths: Record<string, string> = {
  lab: 'M3 12h4l3-8 4 16 3-8h4',
  frontier: 'M3 3h18v18H3z M9 3v18 M15 3v18 M3 9h18 M3 15h18',
  snapshot: 'M3 6l9-4 9 4-9 4z M3 12l9 4 9-4 M3 17l9 4 9-4',
  ci: 'm7 6-5 6 5 6 m10-12 5 6-5 6 M14 3l-4 18',
  github:
    'M9 19c-4 1-4-2-6-2 M15 22v-3c0-1 .1-2-1-2.5 3-.4 6-1.5 6-6a5 5 0 0 0-1.2-3.4A4.8 4.8 0 0 0 18.5 4S17 3.7 14 5a12 12 0 0 0-5 0C6 3.7 4.5 4 4.5 4a4.8 4.8 0 0 0-.3 3.1A5 5 0 0 0 3 10.5c0 4.5 3 5.6 6 6-.8.5-1 1.4-1 2.5v3',
  setup: 'M3 6h6m4 0h8M3 12h11m4 0h3M3 18h3m4 0h11 M9 3v6m5 0v6M6 15v6',
  down: 'm6 9 6 6 6-6',
  shield: 'm12 2 8 3v6c0 5-4 8-8 11-4-3-8-6-8-11V5z M8 12l3 3 5-6',
  arrow: 'M4 12h15m-5-5 5 5-5 5',
  download: 'M12 3v12m-5-5 5 5 5-5 M4 16v4h16v-4',
  copy: 'M8 8h12v13H8z M4 16V3h12',
  grid: 'M3 3h18v18H3z M3 9h18 M9 9v12',
  layers: 'm3 8 9-5 9 5-9 5z M3 13l9 5 9-5',
  reset: 'M3 5v5h5 M4 10a8 8 0 1 1 .5 7',
  terminal: 'M3 4h18v16H3z M6 8l4 4-4 4 M12 16h5',
  check: 'm4 12 5 5L20 6',
  close: 'm5 5 14 14M19 5 5 19',
  upload: 'M12 16V3m-5 5 5-5 5 5 M4 16v5h16v-5',
  file: 'M5 2h9l5 5v15H5z M14 2v6h5 M8 12h8m-8 4h8',
  chart: 'M3 3v18h18 M6 16l4-6 4 3 6-8',
  flag: 'M5 22V3m0 0c5-4 9 4 15 0v10c-6 4-10-4-15 0',
  data: 'M3 4h18v16H3z M3 9h18m-12 0v11',
  external: 'M14 4h6v6 M20 4l-9 9 M10 5H4v15h15v-6',
  info: 'M12 11v6 M12 7v1',
  code: 'm6 8-4 4 4 4m12-8 4 4-4 4m-5-12-3 16',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
}
export function icon(name: string, size = 16) {
  return `<svg class="icon" aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`
}
export const esc = (s: unknown) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
export const pct = (v: number) => (100 * v).toFixed(1) + '%'
export const ratio = (v: number | null) => (v === null ? '—' : v.toFixed(2) + '×')
export function metricTone(
  value: number | null,
  limit: number | undefined,
  higherIsBetter: boolean,
  previous?: number | null,
) {
  if (value === null) return ''
  const worseThan = (other: number) => (higherIsBetter ? value < other : value > other)
  if (limit !== undefined && worseThan(limit)) return 'metric-bad'
  if (previous == null || value === previous) return ''
  return worseThan(previous) ? 'metric-bad' : 'metric-good'
}
export const uid = (v: number) => String(v).padStart(3, '0')
export function help(label: string, body: string) {
  return `<span class="help"><button type="button" aria-label="${esc(label)} help" aria-describedby="tip-${label.replace(/\W/g, '')}">?</button><span class="tip" role="tooltip" id="tip-${label.replace(/\W/g, '')}">${esc(body)}</span></span>`
}
export function slider(
  id: string,
  label: string,
  value: number,
  min: number,
  max: number,
  step: number,
  display: string,
  tip = '',
) {
  return `<div class="control"><div><label for="${id}">${label}</label>${tip ? help(label, tip) : ''}<output for="${id}">${display}</output></div><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${value}" style="--fill:${((value - min) / (max - min)) * 100}%"></div>`
}
export function save(name: string, body: string, type: string) {
  const url = URL.createObjectURL(new Blob([body], { type })),
    link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
let timer = 0
export function notice(message: string) {
  const n = document.querySelector('#notice')!
  n.textContent = message
  n.classList.add('show')
  clearTimeout(timer)
  timer = window.setTimeout(() => n.classList.remove('show'), 2600)
}
export async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    notice('Copied to clipboard')
  } catch {
    const area = document.createElement('textarea')
    area.value = text
    document.body.append(area)
    area.select()
    const ok = document.execCommand('copy')
    area.remove()
    notice(ok ? 'Copied to clipboard' : 'Clipboard unavailable')
  }
}

export function foldSettings(root: HTMLElement, expanded = false) {
  const rail = root.querySelector('.rail')
  if (!rail || rail.querySelector('.rail-fold')) return
  const settings = document.createElement('div')
  settings.className = 'aux-settings' + (expanded ? ' expanded' : '')
  while (rail.firstChild) settings.append(rail.firstChild)
  const button = document.createElement('button')
  button.className = 'rail-fold'
  button.setAttribute('aria-expanded', String(expanded))
  button.innerHTML =
    icon('setup') + ' ' + (settings.querySelector('h2')?.textContent ?? 'Settings') + ' ' + icon('down')
  button.onclick = () => {
    const expanded = settings.classList.toggle('expanded')
    button.setAttribute('aria-expanded', String(expanded))
  }
  rail.append(button, settings)
}
